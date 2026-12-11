//! The MCP server for users of a release (R-04, Q-144): the app ships `server.js` as a resource
//! and copies it to a fixed place, `<config>/lumencarta/mcp/server.js`, because the place of the
//! resource can change (an AppImage is mounted somewhere else on every start). Next to it,
//! `app.json` says where the app is, so the server can start it for rendering without the app
//! running. The Settings dialog shows the line for Claude with the fixed path.

use std::path::{Path, PathBuf};

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpServerInfo {
    /// The installed server, or None when this build has none (e.g. `tauri dev` without
    /// `pnpm build:mcp`).
    pub server: Option<String>,
    /// Why there is no server, for the Settings dialog.
    pub problem: Option<String>,
}

/// Where the server is installed.
pub fn install_dir() -> PathBuf {
    crate::packs::config_dir().join("mcp")
}

/// The app's own file: an AppImage's real file, not its temporary mount.
pub fn app_path() -> PathBuf {
    if let Some(image) = std::env::var_os("APPIMAGE").filter(|v| !v.is_empty()) {
        return PathBuf::from(image);
    }
    std::env::current_exe().unwrap_or_default()
}

/// Copies `resource` to `dir/server.js` when it is missing or differs, and writes `dir/app.json`
/// with the app's path. Writes through a temporary file, so a running server never reads half.
pub fn install(resource: &Path, dir: &Path, app: &Path) -> Result<PathBuf, String> {
    let bytes = std::fs::read(resource)
        .map_err(|e| format!("Cannot read the MCP server {}: {e}", resource.display()))?;
    std::fs::create_dir_all(dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    let server = dir.join("server.js");
    if std::fs::read(&server).ok().as_deref() != Some(bytes.as_slice()) {
        write_atomic(&server, &bytes)?;
    }
    let app_json = serde_json::json!({ "app": app.to_string_lossy() });
    let text = format!("{}\n", serde_json::to_string_pretty(&app_json).unwrap_or_default());
    if std::fs::read_to_string(dir.join("app.json")).ok().as_deref() != Some(text.as_str()) {
        write_atomic(&dir.join("app.json"), text.as_bytes())?;
    }
    Ok(server)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes).map_err(|e| format!("Cannot write {}: {e}", tmp.display()))?;
    std::fs::rename(&tmp, path).map_err(|e| format!("Cannot write {}: {e}", path.display()))
}

/// Installs the server from the app's resources, if it has one.
pub fn install_from(resource: Option<PathBuf>) -> McpServerInfo {
    match resource.filter(|r| r.exists()) {
        None => McpServerInfo {
            server: None,
            problem: Some(
                "This build has no MCP server (a development build: run pnpm build:mcp).".into(),
            ),
        },
        Some(resource) => match install(&resource, &install_dir(), &app_path()) {
            Ok(server) => McpServerInfo { server: Some(server.to_string_lossy().into_owned()), problem: None },
            Err(problem) => McpServerInfo { server: None, problem: Some(problem) },
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("lumencarta-mcp-install-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn copies_the_server_and_writes_where_the_app_is() {
        let d = dir("copy");
        let resource = d.join("resource.js");
        std::fs::write(&resource, b"// server 1").unwrap();
        let target = d.join("mcp");
        let app = d.join("Lumencarta.AppImage");
        let server = install(&resource, &target, &app).unwrap();
        assert_eq!(server, target.join("server.js"));
        assert_eq!(std::fs::read(&server).unwrap(), b"// server 1");
        let written: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(target.join("app.json")).unwrap()).unwrap();
        assert_eq!(written["app"], app.to_string_lossy().as_ref());
        // A new version replaces it; the same one leaves it alone.
        std::fs::write(&resource, b"// server 2").unwrap();
        install(&resource, &target, &app).unwrap();
        assert_eq!(std::fs::read(&server).unwrap(), b"// server 2");
        assert!(!target.join("server.tmp").exists());
    }

    #[test]
    fn reports_a_missing_resource() {
        let info = install_from(Some(dir("missing").join("nope.js")));
        assert_eq!(info.server, None);
        assert!(info.problem.unwrap().contains("pnpm build:mcp"));
        assert_eq!(install_from(None).server, None);
    }
}
