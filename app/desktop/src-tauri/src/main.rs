// main.rs — Tauri desktop entry point.
// Build: cargo build --release --features tauri-integration --bin ama-desktop
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    ama_tauri::run();
}
