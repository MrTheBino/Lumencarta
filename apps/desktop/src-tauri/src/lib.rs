//! Tauri shell for Lumencarta. All editor logic lives in the TypeScript packages; this crate only
//! hosts the window and offers a few diagnostic commands.
//!
//! Environment variables (diagnostics, used by CI and the performance spike):
//! - `LUMENCARTA_SMOKE=1`: exit with code 0 as soon as the first frame is rendered.
//! - `LUMENCARTA_SCENE=perf`: start the 5,000-sprite performance scene instead of the editor.
//! - `LUMENCARTA_PERF_SPRITES=<n>`: sprite count for the performance scene (default 5000).
//! - `LUMENCARTA_PERF_EXIT=1`: exit after the performance report is printed.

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
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            launch_options,
            log_frontend_error,
            log_renderer,
            frame_rendered,
            report_perf
        ])
        .run(tauri::generate_context!())
        .expect("Lumencarta failed to start the Tauri runtime");
}
