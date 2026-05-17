// hardware.rs — Hardware acceleration decision tree (BLUEPRINT §15.4).
// configure_acceleration() returns n_gpu_layers for llama.cpp / ggml backends.
// CONSTRAINT-07: every GPU path has a CPU fallback path that returns 0.

/// Returns the optimal `n_gpu_layers` value for the current platform per BLUEPRINT §15.4.
/// Pass the result directly to `LlamaModelParams::n_gpu_layers`.
/// 0 = CPU-only (CONSTRAINT-07 fallback).
pub fn configure_acceleration() -> i32 {
    detect_gpu_layers()
}

// ── One detect_gpu_layers() definition per target (no dead-code warnings) ────

/// macOS: Metal is always present on Apple Silicon; compile-time guarantee.
#[cfg(any(target_os = "macos", target_os = "ios"))]
fn detect_gpu_layers() -> i32 {
    99
}

/// Android: MediaTek → force CPU (buggy drivers pre-2024); else Vulkan=20, NNAPI=10.
#[cfg(target_os = "android")]
fn detect_gpu_layers() -> i32 {
    if is_mediatek() {
        return 0;
    }
    if vulkan_available() {
        return 20;
    }
    if nnapi_available() {
        return 10;
    }
    0
}

/// Windows: DirectML preferred, then Vulkan, then CPU.
#[cfg(target_os = "windows")]
fn detect_gpu_layers() -> i32 {
    if directml_available() {
        return 99;
    }
    if vulkan_available() {
        return 99;
    }
    0
}

/// Linux: Vulkan if loader is present, else CPU.
#[cfg(target_os = "linux")]
fn detect_gpu_layers() -> i32 {
    if vulkan_available() {
        return 99;
    }
    0
}

/// Unknown platform — CPU fallback (CONSTRAINT-07).
#[cfg(not(any(
    target_os = "macos",
    target_os = "ios",
    target_os = "android",
    target_os = "windows",
    target_os = "linux",
)))]
fn detect_gpu_layers() -> i32 {
    0
}

// ── Vulkan runtime check (Linux + Android) ───────────────────────────────────

#[cfg(any(target_os = "linux", target_os = "android"))]
fn vulkan_available() -> bool {
    let lib = if cfg!(target_os = "android") {
        "libvulkan.so"
    } else {
        "libvulkan.so.1"
    };
    try_dlopen(lib)
}

// ── Vulkan runtime check (Windows) ───────────────────────────────────────────

#[cfg(target_os = "windows")]
fn vulkan_available() -> bool {
    try_loadlibrary("vulkan-1.dll")
}

// ── DirectML (Windows-only) ───────────────────────────────────────────────────

#[cfg(target_os = "windows")]
fn directml_available() -> bool {
    try_loadlibrary("DirectML.dll")
}

// ── NNAPI (Android-only) ──────────────────────────────────────────────────────

#[cfg(target_os = "android")]
fn nnapi_available() -> bool {
    // libneuralnetworks.so ships on Android API 27+ (Oreo 8.1).
    try_dlopen("libneuralnetworks.so")
}

// ── MediaTek detection (Android-only) ────────────────────────────────────────

#[cfg(target_os = "android")]
fn is_mediatek() -> bool {
    // MediaTek chips expose "MT6xxx" / "MT8xxx" identifiers in /proc/cpuinfo.
    std::fs::read_to_string("/proc/cpuinfo")
        .map(|s| {
            let lower = s.to_ascii_lowercase();
            lower.contains("mediatek") || lower.contains("mt6") || lower.contains("mt8")
        })
        .unwrap_or(false)
}

// ── dlopen shim (Linux + Android) ─────────────────────────────────────────────

#[cfg(any(target_os = "linux", target_os = "android"))]
extern "C" {
    fn dlopen(filename: *const std::ffi::c_char, flag: i32) -> *mut std::ffi::c_void;
    fn dlclose(handle: *mut std::ffi::c_void) -> i32;
}

/// Try to load `lib` with dlopen; close immediately and return true if it succeeds.
#[cfg(any(target_os = "linux", target_os = "android"))]
fn try_dlopen(lib: &str) -> bool {
    use std::ffi::CString;
    let Ok(name) = CString::new(lib) else {
        return false;
    };
    // SAFETY: name is a valid null-terminated C string; handle is null-checked before dlclose.
    unsafe {
        let handle = dlopen(name.as_ptr(), 2 /* RTLD_NOW */);
        if handle.is_null() {
            return false;
        }
        dlclose(handle);
        true
    }
}

// ── LoadLibraryW shim (Windows) ───────────────────────────────────────────────

#[cfg(target_os = "windows")]
extern "system" {
    fn LoadLibraryW(name: *const u16) -> *mut std::ffi::c_void;
    fn FreeLibrary(module: *mut std::ffi::c_void) -> i32;
}

/// Try to load `dll` with LoadLibraryW; free immediately and return true if it succeeds.
#[cfg(target_os = "windows")]
fn try_loadlibrary(dll: &str) -> bool {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    let wide: Vec<u16> = OsStr::new(dll)
        .encode_wide()
        .chain(std::iter::once(0u16))
        .collect();
    // SAFETY: wide is a valid null-terminated UTF-16 string; handle is null-checked before free.
    unsafe {
        let handle = LoadLibraryW(wide.as_ptr());
        if handle.is_null() {
            return false;
        }
        FreeLibrary(handle);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn configure_acceleration_returns_valid_layers() {
        let n = configure_acceleration();
        assert!(
            n == 0 || n == 10 || n == 20 || n == 99,
            "n_gpu_layers must be one of {{0, 10, 20, 99}}; got {n}"
        );
    }

    #[test]
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    fn apple_always_uses_metal() {
        assert_eq!(configure_acceleration(), 99);
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn linux_result_is_zero_or_vulkan() {
        let n = configure_acceleration();
        assert!(n == 0 || n == 99, "Linux must return 0 (CPU) or 99 (Vulkan), got {n}");
    }

    #[test]
    #[cfg(target_os = "windows")]
    fn windows_result_is_zero_or_gpu() {
        let n = configure_acceleration();
        assert!(n == 0 || n == 99, "Windows must return 0 or 99, got {n}");
    }
}
