// lib.rs — ama-tauri library root.
// Provides FFI bindings and Tauri command stubs for the desktop application.
// Build with --features tauri-integration (requires webkit2gtk) to produce the full app.
pub mod audio;
pub mod commands;
pub mod ffi;
pub mod hardware;
pub mod models;
pub mod orchestration;
pub mod pipeline;
pub mod post_process;

/// Start the Tauri desktop application.
///
/// `tauri::generate_handler!` must be called in the crate that defines the
/// `#[tauri::command]` functions (this lib) so the auxiliary proc-macro output
/// is in scope. `main.rs` delegates here instead of calling it directly.
#[cfg(feature = "tauri-integration")]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::transcribe_chunk,
            commands::generate_summary,
            commands::get_device_tier,
            commands::load_model,
            commands::unload_model,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run ama-desktop");
}
