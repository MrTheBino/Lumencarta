//! Tauri shell for Lumencarta. All editor logic lives in the TypeScript packages; this crate only
//! hosts the window and offers a few diagnostic commands.
//!
//! Environment variables (diagnostics, used by CI and the performance spike):
//! - `LUMENCARTA_SMOKE=1`: exit with code 0 as soon as the first frame is rendered.
//! - `LUMENCARTA_SCENE=perf`: start the 5,000-sprite performance scene instead of the editor.
//! - `LUMENCARTA_PERF_SPRITES=<n>`: sprite count for the performance scene (default 5000).
//! - `LUMENCARTA_PERF_EXIT=1`: exit after the performance report is printed.
//! - `LUMENCARTA_NO_BRIDGE=1`: do not start the live MCP bridge.
//! - `LUMENCARTA_DISCOVERY_DIR=<dir>`: where the bridge writes its discovery file (tests).

mod bridge;

use std::env;

fn env_flag(name: &str) -> bool {
    env::var_os(name).is_some_and(|v| !v.is_empty() && v != "0")
}

/// Launch options for the frontend, read from the environment.
#[derive(serde::Serialize)]
struct LaunchOptions {
    scene: Option<String>,
    perf_sprites: Option<u32>,
}

#[tauri::command]
fn launch_options() -> LaunchOptions {
    LaunchOptions {
        scene: env::var("LUMENCARTA_SCENE").ok(),
        perf_sprites: env::var("LUMENCARTA_PERF_SPRITES")
            .ok()
            .and_then(|v| v.parse().ok()),
    }
}

/// Prints the renderer description (WebGL version, GPU) to stdout.
#[tauri::command]
fn log_renderer(info: String) {
    println!("[renderer] {info}");
}

/// Prints an error reported by the frontend to stderr, so failures are never silent.
#[tauri::command]
fn log_frontend_error(message: String) {
    eprintln!("[frontend error] {message}");
}

/// Reads a map file chosen by the user. Only `.lumencarta` files are accepted.
#[tauri::command]
fn read_map_file(path: String) -> Result<String, String> {
    check_map_path(&path)?;
    std::fs::read_to_string(&path).map_err(|e| format!("{e}"))
}

/// Writes a map file atomically: write a temporary file next to it, then rename.
#[tauri::command]
fn write_map_file(path: String, contents: String) -> Result<(), String> {
    check_map_path(&path)?;
    let tmp = format!("{path}.tmp");
    std::fs::write(&tmp, contents).map_err(|e| format!("{e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("{e}")
    })
}

fn check_map_path(path: &str) -> Result<(), String> {
    if path.ends_with(".lumencarta") {
        Ok(())
    } else {
        Err(format!("Only .lumencarta files can be opened or saved here: {path}"))
    }
}

/// The frontend's answer to a live-bridge request.
#[tauri::command]
fn bridge_response(pending: tauri::State<'_, bridge::Pending>, bridge_id: u64, result: serde_json::Value) {
    if !pending.resolve(bridge_id, result) {
        eprintln!("[bridge] late or unknown response {bridge_id} ignored");
    }
}

/// Called by the frontend after the first frame is on screen.
#[tauri::command]
fn frame_rendered(app: tauri::AppHandle) {
    println!("[app] first frame rendered");
    if env_flag("LUMENCARTA_SMOKE") {
        println!("[smoke] ok");
        app.exit(0);
    }
}

/// Prints the performance report of the perf scene to stdout.
#[tauri::command]
fn report_perf(app: tauri::AppHandle, report: String) {
    println!("[perf] {report}");
    if env_flag("LUMENCARTA_PERF_EXIT") {
        app.exit(0);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let pending = bridge::Pending::default();
    let discovery_dir = bridge::discovery_dir();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(pending.clone())
        .setup({
            let discovery_dir = discovery_dir.clone();
            move |app| {
                if env_flag("LUMENCARTA_NO_BRIDGE") {
                    return Ok(());
                }
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = bridge::serve(handle, pending, discovery_dir).await {
                        eprintln!("[bridge] live MCP bridge unavailable: {e}");
                    }
                });
                Ok(())
            }
        })
        .invoke_handler(tauri::generate_handler![
            launch_options,
            log_frontend_error,
            read_map_file,
            write_map_file,
            bridge_response,
            log_renderer,
            frame_rendered,
            report_perf
        ])
        .build(tauri::generate_context!())
        .expect("Lumencarta failed to start the Tauri runtime");
    app.run(move |_app, event| {
        if let tauri::RunEvent::Exit = event {
            bridge::remove_discovery(&discovery_dir);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn map_paths_must_end_in_lumencarta() {
        assert!(check_map_path("/tmp/a.lumencarta").is_ok());
        assert!(check_map_path("/etc/passwd").is_err());
        assert!(check_map_path("/tmp/a.lumencarta.bak").is_err());
    }

    #[test]
    fn writes_and_reads_back_atomically() {
        let dir = std::env::temp_dir().join(format!("lumencarta-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("m.lumencarta").to_string_lossy().into_owned();
        write_map_file(path.clone(), "{}\n".into()).unwrap();
        assert_eq!(read_map_file(path.clone()).unwrap(), "{}\n");
        assert!(!std::path::Path::new(&format!("{path}.tmp")).exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
