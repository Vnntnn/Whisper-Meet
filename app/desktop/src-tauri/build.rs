// build.rs — Links all 4 native C shared libraries into the Tauri binary.
// Link order is critical: deps must appear before dependents.
// ref: apps/desktop/src-tauri/CLAUDE.md §build.rs Link Order
fn main() {
    // Wire webkit2gtk pkg-config, add cargo:rerun-if-changed for tauri.conf.json,
    // and set Tauri-specific compile flags — only when building the GUI binary.
    if std::env::var_os("CARGO_FEATURE_TAURI_INTEGRATION").is_some() {
        tauri_build::build();
    }
    let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap();
    // From app/desktop/src-tauri/ up three levels to project root, then dist/
    let dist_dir = format!("{manifest_dir}/../../../dist");

    // Tell cargo where to find the shared libraries
    println!("cargo:rustc-link-search=native={dist_dir}");

    // Embed rpath so the test/binary can find .so files at runtime without LD_LIBRARY_PATH
    println!("cargo:rustc-link-arg=-Wl,-rpath,{dist_dir}");

    // Link order: deps before dependents (both whisper and llama depend on ggml)
    println!("cargo:rustc-link-lib=dylib=ggml-base");
    println!("cargo:rustc-link-lib=dylib=ggml-cpu");
    println!("cargo:rustc-link-lib=dylib=ggml");
    println!("cargo:rustc-link-lib=dylib=whisper");
    println!("cargo:rustc-link-lib=dylib=llama");
    println!("cargo:rustc-link-lib=dylib=vad");
    println!("cargo:rustc-link-lib=dylib=rnnoise");

    // dlopen/dlclose are in libdl on Linux (needed by hardware.rs Vulkan detection).
    #[cfg(target_os = "linux")]
    println!("cargo:rustc-link-lib=dl");

    // Re-run if dist/ changes
    println!("cargo:rerun-if-changed={dist_dir}");
}
