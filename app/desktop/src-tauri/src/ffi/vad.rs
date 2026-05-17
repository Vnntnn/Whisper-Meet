// ffi/vad.rs — Safe Rust wrapper around libvad.so (custom C99 VAD).
// C API documented in native/vad/vad.h.
use std::ffi::c_void;

/// Mirror of C `VadResult` struct (4 × 4 bytes = 16 bytes, no padding).
#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub struct VadResult {
    pub is_speech: i32,
    pub energy: f32,
    pub zcr: f32,
    pub noise_floor: f32,
}

// Raw C declarations — no #[link] attr; build.rs provides -lvad.
extern "C" {
    fn vad_create() -> *mut c_void;
    fn vad_process(state: *mut c_void, samples: *const f32, n_samples: i32) -> VadResult;
    fn vad_destroy(state: *mut c_void);
    fn vad_reset(state: *mut c_void);
    fn vad_speech_ratio(state: *mut c_void) -> f32;
    fn vad_noise_floor(state: *mut c_void) -> f32;
}

/// RAII wrapper around a `VadState*` C pointer.
/// Not Sync — the C VAD is not thread-safe; use a Mutex at the call site.
pub struct VadContext {
    ptr: *mut c_void,
}

// SAFETY: VadContext owns its pointer and is only moved, never aliased.
unsafe impl Send for VadContext {}

impl VadContext {
    /// Create a new VAD context. Returns `None` if the C allocator fails.
    pub fn new() -> Option<Self> {
        // SAFETY: vad_create() returns NULL on failure; no preconditions.
        let ptr = unsafe { vad_create() };
        if ptr.is_null() { None } else { Some(Self { ptr }) }
    }

    /// Process one 16 kHz mono frame and return VAD decision + diagnostics.
    /// `frame` must be exactly 480 samples (30 ms at 16 kHz).
    pub fn process(&self, frame: &[f32]) -> (bool, f32, f32) {
        // SAFETY: ptr is non-null (checked in new()); frame slice is valid for the call duration.
        let r = unsafe { vad_process(self.ptr, frame.as_ptr(), frame.len() as i32) };
        (r.is_speech != 0, r.energy, r.zcr)
    }

    /// Reset internal state (noise floor, hangover, speech ratio counters).
    pub fn reset(&self) {
        // SAFETY: ptr is non-null.
        unsafe { vad_reset(self.ptr) }
    }

    /// Fraction of frames since last reset that were classified as speech (0.0–1.0).
    pub fn speech_ratio(&self) -> f32 {
        // SAFETY: ptr is non-null.
        unsafe { vad_speech_ratio(self.ptr) }
    }

    /// Current adaptive noise-floor RMS estimate.
    pub fn noise_floor(&self) -> f32 {
        // SAFETY: ptr is non-null.
        unsafe { vad_noise_floor(self.ptr) }
    }
}

impl Drop for VadContext {
    fn drop(&mut self) {
        if !self.ptr.is_null() {
            // SAFETY: ptr was allocated by vad_create(); no double-free because we own it.
            unsafe { vad_destroy(self.ptr) }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vad_result_size() {
        assert_eq!(std::mem::size_of::<VadResult>(), 16);
    }

    #[test]
    #[ignore = "requires libvad.so at runtime"]
    fn vad_context_smoke() {
        let ctx = VadContext::new().expect("vad_create failed");
        let frame = vec![0.0_f32; 480];
        let (is_speech, _energy, _zcr) = ctx.process(&frame);
        assert!(!is_speech); // silence → no speech
    }
}
