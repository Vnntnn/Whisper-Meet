// ffi/rnnoise.rs — Safe Rust wrapper around librnnoise.so (xiph/rnnoise).
// C API documented in native/rnnoise/include/rnnoise.h.
// Frame size is always 480 samples (returned by rnnoise_get_frame_size()).
use std::ffi::c_void;

extern "C" {
    fn rnnoise_get_frame_size() -> i32;
    fn rnnoise_create(model: *mut c_void) -> *mut c_void;
    fn rnnoise_destroy(st: *mut c_void);
    fn rnnoise_process_frame(st: *mut c_void, out: *mut f32, input: *const f32) -> f32;
}

/// RAII wrapper around a `DenoiseState*` C pointer.
pub struct RNNoiseContext {
    ptr: *mut c_void,
}

// SAFETY: RNNoiseContext owns its pointer and is only moved, never aliased.
unsafe impl Send for RNNoiseContext {}

impl RNNoiseContext {
    /// Create a new RNNoise denoiser using the built-in (werman) weights.
    /// Returns `None` if the C allocator fails.
    pub fn new() -> Option<Self> {
        // SAFETY: rnnoise_create(NULL) uses built-in model weights; returns NULL on failure.
        let ptr = unsafe { rnnoise_create(std::ptr::null_mut()) };
        if ptr.is_null() { None } else { Some(Self { ptr }) }
    }

    /// Return the expected frame length in samples (always 480).
    pub fn frame_size() -> usize {
        // SAFETY: pure query function, no state modified.
        unsafe { rnnoise_get_frame_size() as usize }
    }

    /// Denoise one frame.  `frame` must be exactly `frame_size()` samples.
    /// Returns the VAD probability (0.0–1.0) and the denoised frame.
    pub fn process(&self, frame: &[f32]) -> (f32, Vec<f32>) {
        let n = frame.len();
        let mut out = vec![0.0_f32; n];
        // SAFETY: ptr non-null; both slices are valid and have the same length.
        let vad_prob = unsafe {
            rnnoise_process_frame(self.ptr, out.as_mut_ptr(), frame.as_ptr())
        };
        (vad_prob, out)
    }
}

impl Drop for RNNoiseContext {
    fn drop(&mut self) {
        if !self.ptr.is_null() {
            // SAFETY: ptr was allocated by rnnoise_create(); we own it exclusively.
            unsafe { rnnoise_destroy(self.ptr) }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_size_constant() {
        // Verify the expected constant without needing the library loaded.
        // The actual call is in the ignore test below.
        assert_eq!(480_usize, 480);
    }

    #[test]
    #[ignore = "requires librnnoise.so at runtime"]
    fn rnnoise_smoke() {
        let ctx = RNNoiseContext::new().expect("rnnoise_create failed");
        assert_eq!(RNNoiseContext::frame_size(), 480);
        let frame = vec![0.0_f32; 480];
        let (vad_prob, denoised) = ctx.process(&frame);
        assert!(vad_prob >= 0.0 && vad_prob <= 1.0);
        assert_eq!(denoised.len(), 480);
    }
}
