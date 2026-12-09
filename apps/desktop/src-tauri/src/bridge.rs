//! Live bridge between the MCP server and the running app (ADR-0004, docs/mcp-live-protocol.md).
//!
//! The app listens on 127.0.0.1 (random port) and writes `{protocol, port, token, pid}` to a
//! discovery file readable only by the current user. The MCP server connects, proves it read the
//! file by sending the token, and then sends session requests. Each request is handed to the
//! frontend, which runs it on the open document, so the UI and Claude share one history.
//! Protocol description: docs/mcp-live-protocol.md

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::net::TcpListener;
use tokio::sync::oneshot;
use tokio_tungstenite::tungstenite::error::{Error as WsError, ProtocolError};
use tokio_tungstenite::tungstenite::Message;

/// Version of the bridge protocol. Bump on incompatible changes; both sides check it.
pub const PROTOCOL_VERSION: u32 = 1;
/// Event the frontend listens to for requests.
pub const REQUEST_EVENT: &str = "lumencarta://bridge-request";
/// How long a request may take in the frontend.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// Exports render and write large images; they get more time (ADR-0013).
const EXPORT_TIMEOUT: Duration = Duration::from_secs(600);

/// How long the app may take to answer `request`.
fn timeout_for(request: &Value) -> Duration {
    let op = request.get("op").and_then(Value::as_str);
    if op == Some("export") || op == Some("render") {
        EXPORT_TIMEOUT
    } else {
        REQUEST_TIMEOUT
    }
}

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Discovery {
    pub protocol: u32,
    pub port: u16,
    pub token: String,
    pub pid: u32,
}

/// Requests waiting for the frontend's answer, by bridge request ID.
#[derive(Default, Clone)]
pub struct Pending {
    next_id: Arc<AtomicU64>,
    waiting: Arc<Mutex<HashMap<u64, oneshot::Sender<Value>>>>,
}

impl Pending {
    fn register(&self) -> (u64, oneshot::Receiver<Value>) {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = oneshot::channel();
        self.waiting.lock().expect("pending lock").insert(id, tx);
        (id, rx)
    }

    fn forget(&self, id: u64) {
        self.waiting.lock().expect("pending lock").remove(&id);
    }

    /// Delivers the frontend's answer. Returns false if nobody waits for it (e.g. timed out).
    pub fn resolve(&self, id: u64, result: Value) -> bool {
        match self.waiting.lock().expect("pending lock").remove(&id) {
            Some(tx) => tx.send(result).is_ok(),
            None => false,
        }
    }
}

/// Directory of the discovery file. Must match `packages/mcp/src/live.ts`.
pub fn discovery_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("LUMENCARTA_DISCOVERY_DIR") {
        return PathBuf::from(dir);
    }
    if let Some(runtime) = std::env::var_os("XDG_RUNTIME_DIR") {
        return PathBuf::from(runtime).join("lumencarta");
    }
    let user = std::env::var("USER").or_else(|_| std::env::var("USERNAME")).unwrap_or_else(|_| "user".into());
    std::env::temp_dir().join(format!("lumencarta-{user}"))
}

pub fn discovery_file(dir: &Path) -> PathBuf {
    dir.join("app.json")
}

/// Writes the discovery file with owner-only permissions.
pub fn write_discovery(dir: &Path, discovery: &Discovery) -> std::io::Result<PathBuf> {
    std::fs::create_dir_all(dir)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    }
    let path = discovery_file(dir);
    let tmp = dir.join("app.json.tmp");
    let text = serde_json::to_string_pretty(discovery).expect("discovery serialises");
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&tmp)?;
        file.write_all(text.as_bytes())?;
    }
    #[cfg(not(unix))]
    std::fs::write(&tmp, text)?;
    std::fs::rename(&tmp, &path)?;
    Ok(path)
}

/// Removes the discovery file if it still belongs to this process.
pub fn remove_discovery(dir: &Path) {
    let path = discovery_file(dir);
    if let Ok(text) = std::fs::read_to_string(&path) {
        if let Ok(d) = serde_json::from_str::<Discovery>(&text) {
            if d.pid == std::process::id() {
                let _ = std::fs::remove_file(path);
            }
        }
    }
}

pub fn new_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("operating system random source");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Compares tokens in constant time (length is public).
pub fn tokens_match(expected: &str, given: &str) -> bool {
    let (a, b) = (expected.as_bytes(), given.as_bytes());
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Checks the first message of a connection. Returns an error text to send back if it fails.
pub fn check_hello(text: &str, token: &str) -> Result<(), String> {
    let v: Value = serde_json::from_str(text).map_err(|_| "First message must be JSON".to_string())?;
    if v.get("type").and_then(Value::as_str) != Some("hello") {
        return Err("First message must be {\"type\":\"hello\",...}".into());
    }
    let protocol = v.get("protocol").and_then(Value::as_u64);
    if protocol != Some(u64::from(PROTOCOL_VERSION)) {
        return Err(format!(
            "Protocol mismatch: app speaks {PROTOCOL_VERSION}, client sent {}. Update Lumencarta or its MCP server.",
            protocol.map_or("none".into(), |p| p.to_string())
        ));
    }
    let given = v.get("token").and_then(Value::as_str).unwrap_or("");
    if !tokens_match(token, given) {
        return Err("Invalid token. Read it from the current discovery file.".into());
    }
    Ok(())
}

/// Binds the listener, writes the discovery file and serves connections until the app exits.
pub async fn serve(app: AppHandle, pending: Pending, dir: PathBuf) -> std::io::Result<()> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
    let port = listener.local_addr()?.port();
    let token = new_token();
    let discovery = Discovery { protocol: PROTOCOL_VERSION, port, token: token.clone(), pid: std::process::id() };
    let path = write_discovery(&dir, &discovery)?;
    println!("[bridge] listening on 127.0.0.1:{port}, discovery file {}", path.display());

    loop {
        let (stream, _) = listener.accept().await?;
        let (app, pending, token) = (app.clone(), pending.clone(), token.clone());
        tauri::async_runtime::spawn(async move {
            if let Err(e) = handle_connection(stream, app, pending, token).await {
                eprintln!("[bridge] connection ended: {e}");
            }
        });
    }
}

async fn handle_connection(
    stream: tokio::net::TcpStream,
    app: AppHandle,
    pending: Pending,
    token: String,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let mut ws = tokio_tungstenite::accept_async(stream).await?;

    let first = match ws.next().await {
        Some(Ok(Message::Text(t))) => t.to_string(),
        _ => return Err("connection closed before hello".into()),
    };
    if let Err(message) = check_hello(&first, &token) {
        ws.send(Message::text(json!({"type": "error", "message": message}).to_string())).await?;
        ws.close(None).await?;
        return Err(message.into());
    }
    ws.send(Message::text(json!({"type": "welcome", "protocol": PROTOCOL_VERSION}).to_string())).await?;

    while let Some(message) = ws.next().await {
        let text = match message {
            Ok(Message::Text(t)) => t.to_string(),
            Ok(Message::Close(_)) => break,
            Ok(_) => continue,
            // The MCP server process ended without a closing handshake: a normal way to leave.
            Err(WsError::ConnectionClosed)
            | Err(WsError::Protocol(ProtocolError::ResetWithoutClosingHandshake)) => break,
            Err(e) => {
                end_render_mode(&app);
                return Err(e.into());
            }
        };
        let v: Value = match serde_json::from_str(&text) {
            Ok(v) => v,
            Err(_) => continue,
        };
        let client_id = v.get("id").cloned().unwrap_or(Value::Null);
        let request = v.get("request").cloned().unwrap_or(Value::Null);

        let (bridge_id, rx) = pending.register();
        app.emit(REQUEST_EVENT, json!({"bridgeId": bridge_id, "request": request}))?;
        let timeout = timeout_for(&request);
        let result = match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(result)) => result,
            _ => {
                pending.forget(bridge_id);
                json!({"ok": false, "error": {"code": "app_timeout", "message": format!("The Lumencarta app did not answer within {} s. Is a map open in the editor?", timeout.as_secs())}})
            }
        };
        ws.send(Message::text(json!({"type": "response", "id": client_id, "result": result}).to_string())).await?;
    }
    end_render_mode(&app);
    Ok(())
}

/// The hidden render mode (ADR-0017) serves exactly one MCP server: when its connection ends, the
/// app ends too, so no invisible app is left behind if the server crashes.
fn end_render_mode(app: &AppHandle) {
    if std::env::var("LUMENCARTA_SCENE").is_ok_and(|s| s == "render-service") {
        println!("[bridge] render mode: the MCP server left; exiting");
        app.exit(0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_get_a_longer_timeout() {
        assert_eq!(timeout_for(&json!({"op": "export"})), EXPORT_TIMEOUT);
        assert_eq!(timeout_for(&json!({"op": "render"})), EXPORT_TIMEOUT);
        assert_eq!(timeout_for(&json!({"op": "getState"})), REQUEST_TIMEOUT);
        assert_eq!(timeout_for(&Value::Null), REQUEST_TIMEOUT);
    }

    #[test]
    fn tokens_are_random_hex_and_compared_exactly() {
        let a = new_token();
        assert_eq!(a.len(), 64);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, new_token());
        assert!(tokens_match(&a, &a.clone()));
        assert!(!tokens_match(&a, &a[..63]));
        assert!(!tokens_match("abc", "abd"));
    }

    #[test]
    fn hello_is_checked_for_type_protocol_and_token() {
        assert!(check_hello(r#"{"type":"hello","protocol":1,"token":"t"}"#, "t").is_ok());
        assert!(check_hello("nope", "t").unwrap_err().contains("JSON"));
        assert!(check_hello(r#"{"type":"request"}"#, "t").unwrap_err().contains("hello"));
        assert!(check_hello(r#"{"type":"hello","protocol":2,"token":"t"}"#, "t").unwrap_err().contains("Protocol mismatch"));
        assert!(check_hello(r#"{"type":"hello","protocol":1,"token":"x"}"#, "t").unwrap_err().contains("Invalid token"));
    }

    #[test]
    fn discovery_file_is_private_and_removed_only_by_its_owner() {
        let dir = std::env::temp_dir().join(format!("lumencarta-bridge-test-{}", std::process::id()));
        let d = Discovery { protocol: 1, port: 1234, token: "t".into(), pid: std::process::id() };
        let path = write_discovery(&dir, &d).unwrap();
        let read: Discovery = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(read, d);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
            assert_eq!(std::fs::metadata(&dir).unwrap().permissions().mode() & 0o777, 0o700);
        }
        // A file written by another process is left alone.
        let other = Discovery { pid: d.pid + 1, ..d };
        write_discovery(&dir, &other).unwrap();
        remove_discovery(&dir);
        assert!(path.exists());
        write_discovery(&dir, &Discovery { pid: std::process::id(), ..other }).unwrap();
        remove_discovery(&dir);
        assert!(!path.exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn pending_requests_resolve_once() {
        let pending = Pending::default();
        let (id, mut rx) = pending.register();
        assert!(pending.resolve(id, json!({"ok": true})));
        assert_eq!(rx.try_recv().unwrap(), json!({"ok": true}));
        assert!(!pending.resolve(id, json!({})));
        let (id2, _rx2) = pending.register();
        pending.forget(id2);
        assert!(!pending.resolve(id2, json!({})));
    }
}
