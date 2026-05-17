// ffi/whisper.rs — Safe Rust wrapper around libwhisper.so (whisper.cpp v1.8.4).
// C API: native/whisper/include/whisper.h.
// WhisperFullParams struct layout (304 bytes) verified against binary in Phase 1C.
use std::ffi::{c_void, CStr, CString, c_char};

// ── Opaque C context type ────────────────────────────────────────────────────

/// Opaque handle returned by whisper_init_from_file.
#[repr(C)]
pub struct WhisperCtxOpaque {
    _data: [u8; 0],
    _marker: core::marker::PhantomData<(*mut u8, core::marker::PhantomPinned)>,
}

// ── whisper_full_params (304 bytes, verified) ────────────────────────────────
// Layout computed from whisper.h + confirmed by ctypes sizeof() in test_whisper_binding.py.
// Padding arrays are explicit to match C compiler's struct layout exactly.
#[repr(C)]
pub struct WhisperFullParams {
    pub strategy: i32,            // offset   0: WHISPER_SAMPLING_GREEDY=0
    pub n_threads: i32,           // offset   4
    pub n_max_text_ctx: i32,      // offset   8
    pub offset_ms: i32,           // offset  12
    pub duration_ms: i32,         // offset  16
    pub translate: bool,          // offset  20
    pub no_context: bool,         // offset  21
    pub no_timestamps: bool,      // offset  22
    pub single_segment: bool,     // offset  23
    pub print_special: bool,      // offset  24
    pub print_progress: bool,     // offset  25
    pub print_realtime: bool,     // offset  26
    pub print_timestamps: bool,   // offset  27
    pub token_timestamps: bool,   // offset  28
    _pad0: [u8; 3],               // offsets 29-31 (f32 alignment)
    pub thold_pt: f32,            // offset  32
    pub thold_ptsum: f32,         // offset  36
    pub max_len: i32,             // offset  40
    pub split_on_word: bool,      // offset  44
    _pad1: [u8; 3],               // offsets 45-47 (i32 alignment)
    pub max_tokens: i32,          // offset  48
    pub debug_mode: bool,         // offset  52
    _pad2: [u8; 3],               // offsets 53-55 (i32 alignment)
    pub audio_ctx: i32,           // offset  56
    pub tdrz_enable: bool,        // offset  60
    _pad3: [u8; 3],               // offsets 61-63 (pointer alignment)
    pub suppress_regex: *const c_char,    // offset  64
    pub initial_prompt: *const c_char,    // offset  72
    pub carry_initial_prompt: bool,       // offset  80
    _pad4: [u8; 7],               // offsets 81-87 (pointer alignment)
    pub prompt_tokens: *const i32,        // offset  88
    pub prompt_n_tokens: i32,     // offset  96
    _pad5: [u8; 4],               // offsets 100-103 (pointer alignment)
    pub language: *const c_char,          // offset 104
    pub detect_language: bool,    // offset 112
    pub suppress_blank: bool,     // offset 113
    pub suppress_nst: bool,       // offset 114
    _pad6: u8,                    // offset 115 (f32 alignment)
    pub temperature: f32,         // offset 116
    pub max_initial_ts: f32,      // offset 120
    pub length_penalty: f32,      // offset 124
    pub temperature_inc: f32,     // offset 128
    pub entropy_thold: f32,       // offset 132
    pub logprob_thold: f32,       // offset 136
    pub no_speech_thold: f32,     // offset 140
    pub greedy_best_of: i32,      // offset 144  (greedy struct)
    pub beam_size: i32,           // offset 148  (beam_search struct)
    pub beam_patience: f32,       // offset 152
    _pad7: [u8; 4],               // offsets 156-159 (pointer alignment)
    pub new_segment_callback: *mut c_void,          // offset 160
    pub new_segment_callback_data: *mut c_void,     // offset 168
    pub progress_callback: *mut c_void,             // offset 176
    pub progress_callback_data: *mut c_void,        // offset 184
    pub encoder_begin_callback: *mut c_void,        // offset 192
    pub encoder_begin_callback_data: *mut c_void,   // offset 200
    pub abort_callback: *mut c_void,                // offset 208
    pub abort_callback_data: *mut c_void,           // offset 216
    pub logits_filter_callback: *mut c_void,        // offset 224
    pub logits_filter_callback_data: *mut c_void,   // offset 232
    pub grammar_rules: *const *const c_void,        // offset 240
    pub n_grammar_rules: usize,   // offset 248
    pub i_start_rule: usize,      // offset 256
    pub grammar_penalty: f32,     // offset 264
    pub vad: bool,                // offset 268
    _pad8: [u8; 3],               // offsets 269-271 (pointer alignment)
    pub vad_model_path: *const c_char,    // offset 272
    pub vad_threshold: f32,       // offset 280
    pub vad_min_speech_duration_ms: i32,  // offset 284
    pub vad_min_silence_duration_ms: i32, // offset 288
    pub vad_max_speech_duration_s: f32,   // offset 292
    pub vad_speech_pad_ms: i32,   // offset 296
    pub vad_samples_overlap: f32, // offset 300
}                                 // total:  304 bytes

// ── Raw C extern declarations ────────────────────────────────────────────────

extern "C" {
    fn whisper_init_from_file(path_model: *const c_char) -> *mut WhisperCtxOpaque;
    fn whisper_full_default_params(strategy: i32) -> WhisperFullParams;
    fn whisper_full(
        ctx: *mut WhisperCtxOpaque,
        params: WhisperFullParams,
        samples: *const f32,
        n_samples: i32,
    ) -> i32;
    fn whisper_full_n_segments(ctx: *mut WhisperCtxOpaque) -> i32;
    fn whisper_full_get_segment_text(ctx: *mut WhisperCtxOpaque, i_segment: i32) -> *const c_char;
    fn whisper_full_get_segment_t0(ctx: *mut WhisperCtxOpaque, i_segment: i32) -> i64;
    fn whisper_full_get_segment_t1(ctx: *mut WhisperCtxOpaque, i_segment: i32) -> i64;
    fn whisper_free(ctx: *mut WhisperCtxOpaque);
}

// ── Thai+EN configuration ────────────────────────────────────────────────────

// RULE-C5: always set language="th", detect_language=false for Thai/EN mixed content.
const LANGUAGE: &[u8] = b"th\0";
const INITIAL_PROMPT: &[u8] =
    b"\xe0\xb8\x81\xe0\xb8\xb2\xe0\xb8\xa3\xe0\xb8\x9b\xe0\xb8\xa3\xe0\xb8\x8a\xe0\xb8\xb8\xe0\xb8\xa1 \
      \xe0\xb8\xa1\xe0\xb8\xb5\xe0\xb8\x84\xe0\xb8\xb3\xe0\xb8\xa0\xe0\xb8\xb2\xe0\xb8\xa9\xe0\xb8\xb2\
      \xe0\xb9\x84\xe0\xb8\x97\xe0\xb8\xa2\xe0\xb9\x81\xe0\xb8\xa5\xe0\xb8\xb0\xe0\xb8\xad\xe0\xb8\xb1\
      \xe0\xb8\x87\xe0\xb8\x81\xe0\xb8\xa4\xe0\xb8\xa9 \xe0\xb9\x80\xe0\xb8\x8a\xe0\xb9\x88\xe0\xb8\x99 \
      deploy server API database cloud\0";

// ── Public segment type ──────────────────────────────────────────────────────

#[derive(Debug, Clone)]
#[cfg_attr(feature = "tauri-integration", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(not(feature = "tauri-integration"), derive(serde::Serialize, serde::Deserialize))]
pub struct Segment {
    /// Start time in milliseconds (centiseconds × 10 from whisper).
    pub start_ms: i64,
    /// End time in milliseconds.
    pub end_ms: i64,
    pub text: String,
}

// ── RAII context wrapper ─────────────────────────────────────────────────────

/// RAII wrapper owning a `whisper_context*`.  Not thread-safe without external locking.
pub struct WhisperContext {
    ptr: *mut WhisperCtxOpaque,
}

// SAFETY: WhisperContext owns its pointer exclusively; caller is responsible for locking.
unsafe impl Send for WhisperContext {}

impl WhisperContext {
    /// Load a Whisper model from a GGUF file.
    pub fn new(model_path: &str) -> Result<Self, String> {
        let c_path = CString::new(model_path)
            .map_err(|e| format!("Invalid model path: {e}"))?;
        // SAFETY: c_path is a valid null-terminated C string valid for the duration of this call.
        let ptr = unsafe { whisper_init_from_file(c_path.as_ptr()) };
        if ptr.is_null() {
            Err(format!("whisper_init_from_file failed for: {model_path}"))
        } else {
            Ok(Self { ptr })
        }
    }

    /// Transcribe 16 kHz mono f32 audio.  Returns one segment per Whisper output segment.
    pub fn transcribe(&self, audio: &[f32]) -> Result<Vec<Segment>, String> {
        // SAFETY: whisper_full_default_params returns a fully initialised struct by value.
        let mut params = unsafe { whisper_full_default_params(0) };

        // Apply RULE-C5 Thai/EN configuration
        params.language = LANGUAGE.as_ptr() as *const c_char;
        params.detect_language = false;
        params.initial_prompt = INITIAL_PROMPT.as_ptr() as *const c_char;
        params.no_speech_thold = 0.6;
        params.logprob_thold = -1.0;
        params.n_threads = (num_cpus() as i32).clamp(1, 8);
        params.print_progress = false;
        params.print_realtime = false;
        params.print_timestamps = false;

        // SAFETY: ptr non-null; audio slice valid; params' string pointers point to 'static data.
        let rc = unsafe {
            whisper_full(self.ptr, params, audio.as_ptr(), audio.len() as i32)
        };
        if rc != 0 {
            return Err(format!("whisper_full returned error code {rc}"));
        }

        // SAFETY: ptr non-null; whisper_full succeeded.
        let n_segments = unsafe { whisper_full_n_segments(self.ptr) };
        let mut segments = Vec::with_capacity(n_segments as usize);
        for i in 0..n_segments {
            // SAFETY: i < n_segments; text pointer is valid until next whisper_full call.
            let text_ptr = unsafe { whisper_full_get_segment_text(self.ptr, i) };
            let text = if text_ptr.is_null() {
                String::new()
            } else {
                // SAFETY: text_ptr is a null-terminated UTF-8 string owned by the whisper context.
                unsafe { CStr::from_ptr(text_ptr) }
                    .to_string_lossy()
                    .into_owned()
            };
            // Whisper reports timestamps in centiseconds; convert to ms.
            // SAFETY: ctx non-null; i < n_segments.
            let t0_cs = unsafe { whisper_full_get_segment_t0(self.ptr, i) };
            let t1_cs = unsafe { whisper_full_get_segment_t1(self.ptr, i) };
            segments.push(Segment {
                start_ms: t0_cs * 10,
                end_ms: t1_cs * 10,
                text,
            });
        }
        Ok(segments)
    }
}

impl Drop for WhisperContext {
    fn drop(&mut self) {
        if !self.ptr.is_null() {
            // SAFETY: ptr allocated by whisper_init_from_file; we own it exclusively.
            unsafe { whisper_free(self.ptr) }
        }
    }
}

/// Returns the GPU backend that build_native_gpu.sh would have compiled into whisper.cpp.
/// Whisper uses cmake build-time flags (GGML_METAL, GGML_VULKAN) — there is no runtime
/// n_gpu_layers knob like llama.cpp has.  CONSTRAINT-07: CPU is the implicit fallback
/// when no GPU flag was passed to cmake.
#[cfg(any(target_os = "macos", target_os = "ios"))]
pub fn expected_gpu_backend() -> &'static str { "metal" }

#[cfg(target_os = "linux")]
pub fn expected_gpu_backend() -> &'static str { "vulkan-or-cpu" }

#[cfg(target_os = "windows")]
pub fn expected_gpu_backend() -> &'static str { "directml-or-vulkan-or-cpu" }

#[cfg(not(any(
    target_os = "macos", target_os = "ios",
    target_os = "linux", target_os = "windows",
)))]
pub fn expected_gpu_backend() -> &'static str { "cpu" }

/// Read logical CPU count from /proc/cpuinfo or fall back to 4.
fn num_cpus() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whisper_params_size() {
        assert_eq!(std::mem::size_of::<WhisperFullParams>(), 304,
            "WhisperFullParams size mismatch — check struct layout");
    }

    #[test]
    fn language_bytes_null_terminated() {
        assert_eq!(LANGUAGE.last(), Some(&0u8));
        assert_eq!(INITIAL_PROMPT.last(), Some(&0u8));
    }

    #[test]
    #[ignore = "requires libwhisper.so + model at runtime"]
    fn whisper_load_smoke() {
        let model = std::env::var("AMA_WHISPER_MODEL")
            .unwrap_or_else(|_| "dist/models/stt/ggml-tiny.bin".to_string());
        let ctx = WhisperContext::new(&model).expect("model load failed");
        // Silence → should return empty or no-speech segment
        let audio = vec![0.0_f32; 16000 * 5];
        let _ = ctx.transcribe(&audio);
    }
}
