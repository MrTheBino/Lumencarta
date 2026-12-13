//! Tauri shell for Lumencarta. All editor logic lives in the TypeScript packages; this crate only
//! hosts the window and offers a few diagnostic commands.
//!
//! Environment variables (diagnostics, used by CI and the performance spike):
//! - `LUMENCARTA_SMOKE=1`: run the start-up self-test, render the first frame, then close the
//!   window the way File → Quit does (exit code 0).
//! - `LUMENCARTA_SCENE=perf`: start the 5,000-sprite performance scene instead of the editor.
//! - `LUMENCARTA_SCENE=terrain-perf`: terrain brush stroke on a 40×40 map (phase 6).
//! - `LUMENCARTA_SCENE=objects-perf`: 5,000 objects with shadows, panning and zooming (phase 7).
//! - `LUMENCARTA_SCENE=render-service`: hidden render mode for the MCP server (ADR-0017): no
//!   window is shown; the bridge answers render requests that carry the map.
//! - `LUMENCARTA_PERF_SPRITES=<n>`: sprite count for the performance scene (default 5000).
//! - `LUMENCARTA_PERF_COLORS=<n>`: tints the objects of `objects-perf` in n colours (phase 17).
//! - `LUMENCARTA_PERF_EXIT=1`: exit after the performance report is printed.
//! - `LUMENCARTA_NO_BRIDGE=1`: do not start the live MCP bridge.
//! - `LUMENCARTA_DISCOVERY_DIR=<dir>`: where the bridge writes its discovery file (tests).

mod bridge;
mod export;
mod crashlog;
mod mcp_install;
mod pack_write;
mod packs;
mod plugins;
mod recovery;

use std::env;
use std::sync::Arc;

fn env_flag(name: &str) -> bool {
    env::var_os(name).is_some_and(|v| !v.is_empty() && v != "0")
}

/// Launch options for the frontend, read from the environment.
#[derive(serde::Serialize)]
struct LaunchOptions {
    scene: Option<String>,
    perf_sprites: Option<u32>,
    perf_colors: Option<u32>,
    smoke: bool,
}

#[tauri::command]
fn launch_options() -> LaunchOptions {
    LaunchOptions {
        scene: env::var("LUMENCARTA_SCENE").ok(),
        perf_colors: env::var("LUMENCARTA_PERF_COLORS")
            .ok()
            .and_then(|v| v.parse().ok()),
        perf_sprites: env::var("LUMENCARTA_PERF_SPRITES")
            .ok()
            .and_then(|v| v.parse().ok()),
        smoke: env_flag("LUMENCARTA_SMOKE"),
    }
}

/// The hidden render mode for the MCP server (ADR-0017).
fn is_render_service() -> bool {
    env::var("LUMENCARTA_SCENE").is_ok_and(|s| s == "render-service")
}

/// Prints a diagnostic line from the frontend to stdout (smoke self-test) and logs it.
/// Where the MCP server for Claude is installed (R-04), for the Settings dialog.
#[tauri::command]
fn mcp_server_info(info: tauri::State<'_, mcp_install::McpServerInfo>) -> mcp_install::McpServerInfo {
    info.inner().clone()
}

#[tauri::command]
fn log_info(log: tauri::State<'_, Arc<crashlog::CrashLog>>, message: String) {
    println!("{message}");
    log.line("info", &message);
}

/// Prints the renderer description (WebGL version, GPU) to stdout and logs it.
#[tauri::command]
fn log_renderer(log: tauri::State<'_, Arc<crashlog::CrashLog>>, info: String) {
    println!("[renderer] {info}");
    log.line("renderer", &info);
}

/// Prints an error reported by the frontend to stderr and logs it, so failures are never silent.
#[tauri::command]
fn log_frontend_error(log: tauri::State<'_, Arc<crashlog::CrashLog>>, message: String) {
    eprintln!("[frontend error] {message}");
    log.line("frontend error", &message);
}

/// The app's own settings (P11-02); null until saved once.
#[tauri::command]
fn get_app_settings(state: tauri::State<'_, packs::PackState>) -> serde_json::Value {
    state.app_settings()
}

#[tauri::command]
fn set_app_settings(state: tauri::State<'_, packs::PackState>, settings: serde_json::Value) -> Result<(), String> {
    state.set_app_settings(settings)
}

/// How the previous session ended (P11-04): the next start tells the user where the report is.
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PreviousSession {
    crashed: bool,
    log_dir: String,
}

#[tauri::command]
fn previous_session(state: tauri::State<'_, PreviousSession>) -> PreviousSession {
    state.inner().clone()
}

/// Reads a map or recording file chosen by the user (`.lumencarta`, `.lcrec`).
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

/// Writes the autosave copy of an unsaved map (P11-03).
#[tauri::command]
fn recovery_write(map_id: String, text: String) -> Result<(), String> {
    recovery::write(&recovery::recovery_dir(), &map_id, &text)
}

#[tauri::command]
fn recovery_remove(map_id: String) -> Result<(), String> {
    recovery::remove(&recovery::recovery_dir(), &map_id)
}

#[tauri::command]
fn recovery_list() -> Vec<recovery::RecoveryFile> {
    recovery::list(&recovery::recovery_dir())
}

/// The plugin folders with their plugin.json and script (ADR-0019).
#[tauri::command]
fn list_plugins() -> Vec<plugins::PluginFolder> {
    plugins::list_plugins(&plugins::plugins_dir())
}

/// The plugin folder, for messages.
#[tauri::command]
fn plugins_dir() -> String {
    plugins::plugins_dir().to_string_lossy().into_owned()
}

/// The user's permission decisions for plugins.
#[tauri::command]
fn get_plugin_grants() -> serde_json::Value {
    plugins::read_grants(&plugins::grants_file())
}

#[tauri::command]
fn set_plugin_grant(plugin_id: String, permission: String, decision: String) -> Result<serde_json::Value, String> {
    plugins::set_grant(&plugins::grants_file(), &plugin_id, &permission, &decision)
}

/// Installs or updates a plugin from its files (P11-05; the frontend checked it and asked).
#[tauri::command]
fn install_plugin(plugin_id: String, files: Vec<plugins::PluginFile>) -> Result<(), String> {
    plugins::install(&plugins::plugins_dir(), &plugin_id, &files)
}

/// Removes an installed plugin and its permission decisions.
#[tauri::command]
fn remove_plugin(plugin_id: String) -> Result<serde_json::Value, String> {
    plugins::remove(&plugins::plugins_dir(), &plugin_id)?;
    plugins::forget(&plugins::grants_file(), &plugin_id)
}

/// Switches a plugin off or on (P11-05).
#[tauri::command]
fn set_plugin_enabled(plugin_id: String, enabled: bool) -> Result<serde_json::Value, String> {
    plugins::set_enabled(&plugins::grants_file(), &plugin_id, enabled)
}

/// The plain files of a plugin folder chosen to install.
#[tauri::command]
fn read_plugin_folder(path: String) -> Result<Vec<(String, String)>, String> {
    plugins::read_folder(std::path::Path::new(&path))
}

/// Writes a pack from a plan made by `planPack` (ADR-0022); returns its size in bytes.
#[tauri::command]
async fn pack_write(
    plan: Vec<pack_write::PlannedFile>,
    out: String,
    opened: Option<String>,
    remove_sources: Option<bool>,
) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let result =
            pack_write::write_pack(&plan, std::path::Path::new(&out), opened.as_deref().map(std::path::Path::new));
        // Temporary images of a scene package go once written (or once the write failed).
        if remove_sources == Some(true) {
            for f in &plan {
                if let pack_write::PlannedFile::File { file, .. } = f {
                    let _ = std::fs::remove_file(file);
                }
            }
        }
        result
    })
    .await
    .map_err(|e| format!("{e}"))?
}

/// Copies a Lumencarta pack into the pack folder (`replace`: a pack of that name may be replaced).
#[tauri::command]
fn install_pack(state: tauri::State<'_, packs::PackState>, path: String, replace: bool) -> Result<String, String> {
    packs::install_pack(&state, std::path::Path::new(&path), replace)
}

/// Size of a file (the pack editor opens an `.lcpack` anywhere on disk).
#[tauri::command]
fn file_size(path: String) -> Result<u64, String> {
    std::fs::metadata(&path).map(|m| m.len()).map_err(|e| format!("Cannot read {path}: {e}"))
}

/// Reads a byte range of any file (the pack editor reads an opened `.lcpack` in place).
#[tauri::command]
fn read_file_range(path: String, offset: u64, length: u64) -> Result<tauri::ipc::Response, String> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = std::fs::File::open(&path).map_err(|e| format!("Cannot read {path}: {e}"))?;
    file.seek(SeekFrom::Start(offset)).map_err(|e| format!("Cannot read {path}: {e}"))?;
    let mut buf = vec![0u8; length as usize];
    file.read_exact(&mut buf).map_err(|e| format!("Cannot read {path}: {e}"))?;
    Ok(tauri::ipc::Response::new(buf))
}

/// The image files below a folder (adding a whole folder to a pack).
#[tauri::command]
fn list_image_files(dir: String) -> Result<Vec<String>, String> {
    pack_write::image_files(std::path::Path::new(&dir))
}

/// Reads any file as bytes (a `.lcplugin` chosen to install; the frontend reads the zip).
#[tauri::command]
fn read_file_bytes(path: String) -> Result<tauri::ipc::Response, String> {
    std::fs::read(&path).map(tauri::ipc::Response::new).map_err(|e| format!("Cannot read {path}: {e}"))
}

/// The picture files a map may refer to (tracing images, ADR-0028).
const PICTURE_EXTENSIONS: [&str; 4] = ["png", "webp", "jpg", "jpeg"];

/// Reads a tracing image. The path comes from a map file, which may come from somebody else: only
/// pictures, and no `\\server` paths, where Windows would sign in to a foreign computer.
#[tauri::command]
async fn read_picture(path: String) -> Result<tauri::ipc::Response, String> {
    check_picture_path(&path)?;
    tauri::async_runtime::spawn_blocking(move || std::fs::read(&path).map_err(|e| format!("Cannot read {path}: {e}")))
        .await
        .map_err(|e| format!("{e}"))?
        .map(tauri::ipc::Response::new)
}

fn check_picture_path(path: &str) -> Result<(), String> {
    let is = |c: Option<char>| matches!(c, Some('/' | '\\'));
    let mut chars = path.chars();
    if is(chars.next()) && is(chars.next()) {
        return Err(format!("Pictures on network paths are not read: {path}"));
    }
    let ext = std::path::Path::new(path).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if PICTURE_EXTENSIONS.contains(&ext.as_str()) {
        Ok(())
    } else {
        Err(format!("Only PNG, WebP and JPEG pictures can be used: {path}"))
    }
}

/// Reads a text file for a plugin. The frontend calls it only after the permission check.
#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("{e}"))
}

/// Writes a text file atomically: a plugin export, or a file a plugin with permission writes.
#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    packs::write_atomic(std::path::Path::new(&path), contents.as_bytes())
}

/// Maps (`.lumencarta`) and recordings of actions (`.lcrec`, ADR-0025) only.
fn check_map_path(path: &str) -> Result<(), String> {
    if path.ends_with(".lumencarta") || path.ends_with(".lcrec") {
        Ok(())
    } else {
        Err(format!(
            "Only .lumencarta maps and .lcrec recordings can be opened or saved here: {path}"
        ))
    }
}

/// Current pack settings (folder and where it comes from).
#[tauri::command]
fn get_pack_settings(state: tauri::State<'_, packs::PackState>) -> packs::EffectiveSettings {
    state.effective()
}

/// Sets and saves the pack folder.
#[tauri::command]
fn set_packs_dir(state: tauri::State<'_, packs::PackState>, dir: String) -> Result<packs::EffectiveSettings, String> {
    state.set_packs_dir(dir)
}

/// Lists the pack files in the pack folder.
#[tauri::command]
fn list_pack_files(state: tauri::State<'_, packs::PackState>) -> Result<Vec<packs::PackFileInfo>, String> {
    packs::list_pack_files(&state)
}

#[tauri::command]
fn pack_size(state: tauri::State<'_, packs::PackState>, file_name: String) -> Result<u64, String> {
    packs::pack_size(&state, &file_name)
}

/// Reads a byte range of a pack file as raw bytes.
#[tauri::command]
fn read_pack_range(
    state: tauri::State<'_, packs::PackState>,
    file_name: String,
    offset: u64,
    length: u64,
) -> Result<tauri::ipc::Response, String> {
    packs::read_range(&state, &file_name, offset, length).map(tauri::ipc::Response::new)
}

/// Reads a cache entry as raw bytes; an empty response means "not cached" (entries are never empty).
#[tauri::command]
fn cache_get(
    state: tauri::State<'_, packs::PackState>,
    area: String,
    key: String,
) -> Result<tauri::ipc::Response, String> {
    let ext = if area == "index" { "json" } else { "bin" };
    let path = packs::cache_file(&state, &area, &key, ext)?;
    Ok(tauri::ipc::Response::new(std::fs::read(path).unwrap_or_default()))
}

/// Writes a cache entry atomically. The value comes as the raw request body.
#[tauri::command]
fn cache_set(state: tauri::State<'_, packs::PackState>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(str::to_owned)
            .ok_or_else(|| format!("missing header {name}"))
    };
    let area = header("x-cache-area")?;
    let key = packs::percent_decode(&header("x-cache-key")?)?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("cache_set expects raw bytes".into());
    };
    let ext = if area == "index" { "json" } else { "bin" };
    packs::write_atomic(&packs::cache_file(&state, &area, &key, ext)?, bytes)
}

/// Which of these files exist. The save dialog asks before it replaces the file chosen there, but an
/// export of every floor writes several files with names made from it.
#[tauri::command]
fn existing_files(paths: Vec<String>) -> Vec<String> {
    paths.into_iter().filter(|p| std::path::Path::new(p).exists()).collect()
}

/// Starts writing an exported image or dd2vtt file (ADR-0013). Returns the export ID.
#[tauri::command]
fn export_begin(
    exports: tauri::State<'_, export::Exports>,
    path: String,
    format: export::Format,
    width: u32,
    height: u32,
    dd2vtt: Option<String>,
    quality: Option<u8>,
) -> Result<u64, String> {
    exports.begin(path, format, width, height, dd2vtt, quality)
}

/// Appends whole RGBA rows (raw request body; header `x-export-id`).
#[tauri::command]
fn export_rows(exports: tauri::State<'_, export::Exports>, request: tauri::ipc::Request<'_>) -> Result<u32, String> {
    let id = request
        .headers()
        .get("x-export-id")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok())
        .ok_or("missing header x-export-id")?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("export_rows expects raw bytes".into());
    };
    exports.rows(id, bytes)
}

/// Completes the export file; returns its size in bytes.
// Not on the main thread: compressing a large WebP takes seconds, and the window would stand still.
#[tauri::command(async)]
fn export_finish(exports: tauri::State<'_, export::Exports>, id: u64) -> Result<u64, String> {
    exports.finish(id)
}

/// Stops an export and removes its temporary files.
#[tauri::command]
fn export_cancel(exports: tauri::State<'_, export::Exports>, id: u64) {
    exports.cancel(id);
}

/// The frontend's answer to a live-bridge request.
#[tauri::command]
fn bridge_response(pending: tauri::State<'_, bridge::Pending>, bridge_id: u64, result: serde_json::Value) {
    if !pending.resolve(bridge_id, result) {
        eprintln!("[bridge] late or unknown response {bridge_id} ignored");
    }
}

/// Render mode (ADR-0017): the frontend listens and the packs are loaded; start the bridge, which
/// writes the discovery file the MCP server waits for. Runs once.
#[tauri::command]
fn render_service_ready(
    app: tauri::AppHandle,
    pending: tauri::State<'_, bridge::Pending>,
    started: tauri::State<'_, RenderServiceStarted>,
) {
    if !is_render_service() || started.0.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return;
    }
    let pending = pending.inner().clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = bridge::serve(app, pending, bridge::discovery_dir()).await {
            eprintln!("[bridge] render mode bridge unavailable: {e}");
        }
    });
}

#[derive(Default)]
struct RenderServiceStarted(std::sync::atomic::AtomicBool);

/// Called by the frontend after the first frame is on screen.
#[tauri::command]
fn frame_rendered() {
    println!("[app] first frame rendered");
}

/// Prints the performance report of the perf scene to stdout.
#[tauri::command]
fn report_perf(app: tauri::AppHandle, report: String) {
    println!("[perf] {report}");
    if env_flag("LUMENCARTA_PERF_EXIT") {
        app.exit(0);
    }
}

/// Whether file dialogs should go through the xdg-desktop-portal. The dialog plugin uses
/// GtkFileChooserNative, which shows the GTK dialog unless `GTK_USE_PORTAL=1`; on KDE the portal
/// shows the KDE file dialog instead. A value the user set is always kept.
fn use_file_portal(xdg_current_desktop: Option<&str>, gtk_use_portal: Option<&str>) -> bool {
    gtk_use_portal.is_none()
        && xdg_current_desktop
            .is_some_and(|desktops| desktops.split(':').any(|d| d.eq_ignore_ascii_case("KDE")))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Native file dialogs on KDE. Set before anything else, while the process has one thread.
    #[cfg(target_os = "linux")]
    if use_file_portal(
        std::env::var("XDG_CURRENT_DESKTOP").ok().as_deref(),
        std::env::var("GTK_USE_PORTAL").ok().as_deref(),
    ) {
        std::env::set_var("GTK_USE_PORTAL", "1");
    }
    // Local crash reports (P11-04): a log, a panic report, and a marker of the running session.
    let log = crashlog::CrashLog::new(crashlog::log_dir());
    log.install_panic_hook();
    crashlog::prune(log.dir(), std::time::SystemTime::now());
    let editor_session = !is_render_service();
    let crashed = editor_session && crashlog::begin_session(log.dir());
    let previous = PreviousSession { crashed, log_dir: log.dir().to_string_lossy().into_owned() };
    let log_dir = log.dir().to_path_buf();
    let pending = bridge::Pending::default();
    let discovery_dir = bridge::discovery_dir();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Arc::clone(&log))
        .manage(previous)
        .manage(pending.clone())
        .manage(RenderServiceStarted::default())
        .manage(export::Exports::default())
        .manage(packs::PackState::load(packs::config_dir(), packs::cache_dir()))
        .setup({
            let discovery_dir = discovery_dir.clone();
            move |app| {
                // The window is created hidden (tauri.conf.json) and shown except in render mode, so
                // the render mode never flashes a window. The editor always starts maximized
                // (UI-19); maximized before it is shown, so it does not jump.
                use tauri::Manager;
                // The MCP server for Claude, copied to a fixed place (R-04); not in render mode.
                let mcp = if is_render_service() {
                    mcp_install::McpServerInfo { server: None, problem: Some("render mode".into()) }
                } else {
                    let resource =
                        app.path().resolve("mcp/server.js", tauri::path::BaseDirectory::Resource).ok();
                    mcp_install::install_from(resource)
                };
                app.manage(mcp);
                if !is_render_service() {
                    if let Some(window) = app.get_webview_window("main") {
                        window.maximize()?;
                        window.show()?;
                    }
                }
                // SIGTERM (shutdown, a parent process stopping us) ends the app normally.
                #[cfg(unix)]
                {
                    let handle = app.handle().clone();
                    tauri::async_runtime::spawn(async move {
                        use tokio::signal::unix::{signal, SignalKind};
                        if let Ok(mut term) = signal(SignalKind::terminate()) {
                            term.recv().await;
                            handle.exit(0);
                        }
                    });
                }
                // The render mode starts its bridge when the frontend is ready (render_service_ready),
                // so no request arrives before anything listens.
                if env_flag("LUMENCARTA_NO_BRIDGE") || is_render_service() {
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
            mcp_server_info,
            log_frontend_error,
            read_map_file,
            write_map_file,
            bridge_response,
            render_service_ready,
            get_pack_settings,
            set_packs_dir,
            list_pack_files,
            pack_size,
            read_pack_range,
            cache_get,
            cache_set,
            log_renderer,
            log_info,
            frame_rendered,
            report_perf,
            existing_files,
            export_begin,
            export_rows,
            export_finish,
            export_cancel,
            previous_session,
            get_app_settings,
            set_app_settings,
            list_plugins,
            plugins_dir,
            recovery_write,
            recovery_remove,
            recovery_list,
            get_plugin_grants,
            set_plugin_grant,
            install_plugin,
            remove_plugin,
            set_plugin_enabled,
            read_plugin_folder,
            read_file_bytes,
            read_picture,
            read_text_file,
            write_text_file,
            pack_write,
            list_image_files,
            file_size,
            read_file_range,
            install_pack
        ])
        .build(tauri::generate_context!())
        .expect("Lumencarta failed to start the Tauri runtime");
    app.run(move |_app, event| {
        if let tauri::RunEvent::Exit = event {
            bridge::remove_discovery(&discovery_dir);
            if editor_session {
                crashlog::end_session(&log_dir);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_portal_only_on_kde_and_never_overrides_the_user() {
        assert!(use_file_portal(Some("KDE"), None));
        assert!(use_file_portal(Some("ubuntu:KDE"), None));
        assert!(!use_file_portal(Some("GNOME"), None));
        assert!(!use_file_portal(None, None));
        assert!(!use_file_portal(Some("KDE"), Some("0")));
    }

    #[test]
    fn map_paths_must_end_in_lumencarta() {
        assert!(check_map_path("/tmp/a.lumencarta").is_ok());
        assert!(check_map_path("/etc/passwd").is_err());
        assert!(check_map_path("/tmp/a.lumencarta.bak").is_err());
        assert!(check_map_path("/tmp/bug.lcrec").is_ok());
        assert!(check_map_path("/tmp/bug.lcrec.json").is_err());
    }

    #[test]
    fn tracing_images_are_local_pictures() {
        assert!(check_picture_path("/maps/crypt.PNG").is_ok());
        assert!(check_picture_path("C:\\maps\\crypt.jpeg").is_ok());
        assert!(check_picture_path("/etc/passwd").is_err());
        assert!(check_picture_path("\\\\server\\share\\a.png").is_err());
        assert!(check_picture_path("//server/share/a.png").is_err());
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
