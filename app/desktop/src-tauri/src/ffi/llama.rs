// ffi/llama.rs — Safe Rust wrapper around libllama.so (llama.cpp v0.0.9045).
// C API: native/llama/include/llama.h.
// Struct sizes verified in Phase 1D via Python ctypes sizeof() assertions.
use std::ffi::{c_void, CString, c_char};

// ── C struct definitions (sizes verified: model=72, ctx=136, batch=56, sampler=1) ──

/// llama_model_params (72 bytes).
#[repr(C)]
pub struct LlamaModelParams {
    pub devices: *mut c_void,                    // offset   0 (8 bytes)
    pub tensor_buft_overrides: *const c_void,    // offset   8 (8 bytes)
    pub n_gpu_layers: i32,                       // offset  16
    pub split_mode: i32,                         // offset  20
    pub main_gpu: i32,                           // offset  24
    _pad0: [u8; 4],                              // offsets 28-31 (pointer alignment)
    pub tensor_split: *const f32,                // offset  32 (8 bytes)
    pub progress_callback: *mut c_void,          // offset  40 (8 bytes)
    pub progress_callback_user_data: *mut c_void,// offset  48 (8 bytes)
    pub kv_overrides: *const c_void,             // offset  56 (8 bytes)
    pub vocab_only: bool,                        // offset  64
    pub use_mmap: bool,                          // offset  65
    pub use_direct_io: bool,                     // offset  66
    pub use_mlock: bool,                         // offset  67
    pub check_tensors: bool,                     // offset  68
    pub use_extra_bufts: bool,                   // offset  69
    pub no_host: bool,                           // offset  70
    pub no_alloc: bool,                          // offset  71
}                                                // total:  72 bytes

/// llama_context_params (136 bytes).
#[repr(C)]
pub struct LlamaContextParams {
    pub n_ctx: u32,              // offset   0
    pub n_batch: u32,            // offset   4
    pub n_ubatch: u32,           // offset   8
    pub n_seq_max: u32,          // offset  12
    pub n_threads: i32,          // offset  16
    pub n_threads_batch: i32,    // offset  20
    pub rope_scaling_type: i32,  // offset  24
    pub pooling_type: i32,       // offset  28
    pub attention_type: i32,     // offset  32
    pub flash_attn_type: i32,    // offset  36
    pub rope_freq_base: f32,     // offset  40
    pub rope_freq_scale: f32,    // offset  44
    pub yarn_ext_factor: f32,    // offset  48
    pub yarn_attn_factor: f32,   // offset  52
    pub yarn_beta_fast: f32,     // offset  56
    pub yarn_beta_slow: f32,     // offset  60
    pub yarn_orig_ctx: u32,      // offset  64
    pub defrag_thold: f32,       // offset  68
    pub cb_eval: *mut c_void,    // offset  72 (8 bytes)
    pub cb_eval_user_data: *mut c_void, // offset 80 (8 bytes)
    pub type_k: i32,             // offset  88
    pub type_v: i32,             // offset  92
    pub abort_callback: *mut c_void,      // offset  96 (8 bytes)
    pub abort_callback_data: *mut c_void, // offset 104 (8 bytes)
    pub embeddings: bool,        // offset 112
    pub offload_kqv: bool,       // offset 113
    pub no_perf: bool,           // offset 114
    pub op_offload: bool,        // offset 115
    pub swa_full: bool,          // offset 116
    pub kv_unified: bool,        // offset 117
    _pad0: [u8; 2],              // offsets 118-119 (pointer alignment)
    pub samplers: *mut c_void,   // offset 120 (8 bytes)
    pub n_samplers: usize,       // offset 128 (8 bytes)
}                                // total: 136 bytes

/// llama_batch (56 bytes) — returned by value from llama_batch_get_one.
#[repr(C)]
pub struct LlamaBatch {
    pub n_tokens: i32,       // offset  0
    _pad0: [u8; 4],          // offsets 4-7 (pointer alignment)
    pub token: *mut i32,     // offset  8 (8 bytes)
    pub embd: *mut f32,      // offset 16 (8 bytes)
    pub pos: *mut i32,       // offset 24 (8 bytes)
    pub n_seq_id: *mut i32,  // offset 32 (8 bytes)
    pub seq_id: *mut *mut i32, // offset 40 (8 bytes)
    pub logits: *mut i8,     // offset 48 (8 bytes)
}                            // total: 56 bytes

/// llama_sampler_chain_params (1 byte).
#[repr(C)]
pub struct LlamaSamplerChainParams {
    pub no_perf: bool,
}

// ── Raw C extern declarations ────────────────────────────────────────────────

extern "C" {
    fn llama_backend_init();
    fn llama_backend_free();
    fn llama_model_default_params() -> LlamaModelParams;
    fn llama_model_load_from_file(path: *const c_char, params: LlamaModelParams) -> *mut c_void;
    fn llama_model_free(model: *mut c_void);
    fn llama_model_get_vocab(model: *mut c_void) -> *mut c_void;
    fn llama_vocab_eos(vocab: *mut c_void) -> i32;
    fn llama_context_default_params() -> LlamaContextParams;
    fn llama_init_from_model(model: *mut c_void, params: LlamaContextParams) -> *mut c_void;
    fn llama_free(ctx: *mut c_void);
    fn llama_tokenize(
        vocab: *mut c_void,
        text: *const c_char,
        text_len: i32,
        tokens: *mut i32,
        n_tokens_max: i32,
        add_special: bool,
        parse_special: bool,
    ) -> i32;
    fn llama_batch_get_one(tokens: *mut i32, n_tokens: i32) -> LlamaBatch;
    fn llama_decode(ctx: *mut c_void, batch: LlamaBatch) -> i32;
    fn llama_sampler_chain_default_params() -> LlamaSamplerChainParams;
    fn llama_sampler_chain_init(params: LlamaSamplerChainParams) -> *mut c_void;
    fn llama_sampler_init_greedy() -> *mut c_void;
    fn llama_sampler_chain_add(chain: *mut c_void, sampler: *mut c_void);
    fn llama_sampler_sample(sampler: *mut c_void, ctx: *mut c_void, idx: i32) -> i32;
    fn llama_sampler_free(sampler: *mut c_void);
    fn llama_token_to_piece(
        vocab: *mut c_void,
        token: i32,
        buf: *mut c_char,
        length: i32,
        lstrip: i32,
        special: bool,
    ) -> i32;
}

// ── RAII context wrapper ─────────────────────────────────────────────────────

/// Holds all three llama.cpp resources: model, context, and greedy sampler.
/// `new()` calls `llama_backend_init()`; `drop()` calls `llama_backend_free()`.
pub struct LlamaContext {
    model: *mut c_void,
    ctx: *mut c_void,
    vocab: *mut c_void,
    sampler: *mut c_void,
    eos_token: i32,
}

// SAFETY: LlamaContext owns all three pointers exclusively; caller provides external locking.
unsafe impl Send for LlamaContext {}

impl LlamaContext {
    /// Load a GGUF model and initialise inference context.
    /// `n_ctx` = KV cache / context window in tokens (512 is sufficient for meeting summaries).
    pub fn new(model_path: &str, n_ctx: u32) -> Result<Self, String> {
        let c_path = CString::new(model_path)
            .map_err(|e| format!("Invalid path: {e}"))?;

        // SAFETY: no preconditions — initialises global ggml state.
        unsafe { llama_backend_init() }

        // GPU layers from BLUEPRINT §15.4 decision tree; 0 = CPU-only (CONSTRAINT-07 fallback).
        // SAFETY: llama_model_default_params returns a fully initialised struct by value.
        let mut mparams = unsafe { llama_model_default_params() };
        mparams.n_gpu_layers = crate::hardware::configure_acceleration();
        mparams.use_mmap = true;

        // SAFETY: c_path is a valid null-terminated C string; mparams is initialised above.
        let model = unsafe { llama_model_load_from_file(c_path.as_ptr(), mparams) };
        if model.is_null() {
            // SAFETY: backend was successfully initialised above.
            unsafe { llama_backend_free() }
            return Err(format!("llama_model_load_from_file failed: {model_path}"));
        }

        // SAFETY: model is non-null.
        let vocab = unsafe { llama_model_get_vocab(model) };
        // SAFETY: vocab is non-null (model was loaded successfully).
        let eos_token = unsafe { llama_vocab_eos(vocab) };

        let n_threads = (std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4) as i32).clamp(1, 8);

        // Initialise inference context (opt-spec §3.3 — summarization tuning).
        // SAFETY: llama_context_default_params returns a fully initialised struct.
        let mut cparams = unsafe { llama_context_default_params() };
        cparams.n_ctx = n_ctx;
        cparams.n_batch = n_ctx;          /* keep ≥ prompt size for single-shot prefill */
        cparams.n_ubatch = 512;            /* micro-batch — large = faster on CPU */
        cparams.n_threads = n_threads;
        cparams.n_threads_batch = n_threads;
        cparams.no_perf = true;            /* skip perf counters */
        cparams.offload_kqv = true;        /* offload KV cache to GPU if available */

        // SAFETY: model non-null; cparams initialised above.
        let ctx = unsafe { llama_init_from_model(model, cparams) };
        if ctx.is_null() {
            // SAFETY: model was allocated by llama_model_load_from_file.
            unsafe { llama_model_free(model); llama_backend_free() }
            return Err("llama_init_from_model failed".to_string());
        }

        // Build greedy sampler chain.
        // SAFETY: llama_sampler_chain_default_params returns initialised struct by value.
        let mut sparams = unsafe { llama_sampler_chain_default_params() };
        sparams.no_perf = true;
        // SAFETY: sparams initialised above.
        let sampler = unsafe { llama_sampler_chain_init(sparams) };
        // SAFETY: llama_sampler_init_greedy() always succeeds.
        let greedy = unsafe { llama_sampler_init_greedy() };
        // SAFETY: sampler and greedy are non-null.
        unsafe { llama_sampler_chain_add(sampler, greedy) }

        Ok(Self { model, ctx, vocab, sampler, eos_token })
    }

    /// Run autoregressive generation on `prompt`, returning up to `max_tokens` new tokens.
    pub fn generate(&self, prompt: &str, max_tokens: u32) -> Result<String, String> {
        let prompt_bytes = prompt.as_bytes();
        let prompt_c = CString::new(prompt_bytes)
            .map_err(|e| format!("Prompt contains null byte: {e}"))?;

        const TOKEN_BUF_MAX: usize = 2048;
        let mut token_buf = vec![0i32; TOKEN_BUF_MAX];

        // SAFETY: vocab non-null; prompt_c valid; token_buf has TOKEN_BUF_MAX elements.
        let n_prompt = unsafe {
            llama_tokenize(
                self.vocab,
                prompt_c.as_ptr(),
                prompt_bytes.len() as i32,
                token_buf.as_mut_ptr(),
                TOKEN_BUF_MAX as i32,
                true,
                true,
            )
        };
        if n_prompt <= 0 {
            return Err(format!("llama_tokenize returned {n_prompt}"));
        }

        // Prefill: process all prompt tokens in one batch.
        // SAFETY: token_buf[..n_prompt] is initialised by llama_tokenize.
        let batch = unsafe { llama_batch_get_one(token_buf.as_mut_ptr(), n_prompt) };
        // SAFETY: ctx non-null; batch is valid.
        let rc = unsafe { llama_decode(self.ctx, batch) };
        if rc != 0 {
            return Err(format!("llama_decode (prefill) returned {rc}"));
        }

        // Autoregressive decode loop.
        let mut pieces = Vec::new();
        let mut piece_buf = vec![0i8; 256];

        for _ in 0..max_tokens {
            // SAFETY: sampler and ctx non-null; idx=-1 selects last logit position.
            let token = unsafe { llama_sampler_sample(self.sampler, self.ctx, -1) };
            if token == self.eos_token {
                break;
            }

            // SAFETY: vocab non-null; token is a valid token id; piece_buf large enough.
            let n_piece = unsafe {
                llama_token_to_piece(
                    self.vocab, token,
                    piece_buf.as_mut_ptr(), piece_buf.len() as i32,
                    0, false,
                )
            };
            if n_piece > 0 {
                // SAFETY: llama_token_to_piece wrote n_piece bytes into piece_buf.
                let slice = unsafe {
                    std::slice::from_raw_parts(piece_buf.as_ptr() as *const u8, n_piece as usize)
                };
                pieces.push(String::from_utf8_lossy(slice).into_owned());
            }

            // Feed generated token back as next input.
            let mut next = [token];
            // SAFETY: next[0] is a valid token; 1 token batch.
            let next_batch = unsafe { llama_batch_get_one(next.as_mut_ptr(), 1) };
            // SAFETY: ctx non-null; next_batch valid.
            let rc = unsafe { llama_decode(self.ctx, next_batch) };
            if rc != 0 {
                break;
            }
        }

        Ok(pieces.join(""))
    }
}

impl Drop for LlamaContext {
    fn drop(&mut self) {
        if !self.sampler.is_null() {
            // SAFETY: sampler allocated by llama_sampler_chain_init; we own it.
            unsafe { llama_sampler_free(self.sampler) }
        }
        if !self.ctx.is_null() {
            // SAFETY: ctx allocated by llama_init_from_model; we own it.
            unsafe { llama_free(self.ctx) }
        }
        if !self.model.is_null() {
            // SAFETY: model allocated by llama_model_load_from_file; we own it.
            unsafe { llama_model_free(self.model) }
        }
        // SAFETY: backend_init was called in new(); safe to free here.
        unsafe { llama_backend_free() }
    }
}

// ── ChatML prompt builder (Qwen2.5 format) ──────────────────────────────────

const SYSTEM_PROMPT: &str = "\
คุณเป็นผู้ช่วยสรุปการประชุม สรุปเป็นภาษาไทย \
รักษาคำศัพท์เทคนิคภาษาอังกฤษไว้ตามเดิม เช่น deploy, server, API, database \
ตอบสั้นกระชับ ไม่เกิน 3-4 ประโยค";

/// Build a ChatML prompt for Qwen2.5 meeting summarisation.
pub fn build_chatml_prompt(cluster_text: &str) -> String {
    format!(
        "<|im_start|>system\n{SYSTEM_PROMPT}<|im_end|>\n\
         <|im_start|>user\n{cluster_text}<|im_end|>\n\
         <|im_start|>assistant\n"
    )
}

// ── V2 prompt builders (opt-spec §3.1 + §3.2) ───────────────────────────────

/// Token budget per cluster prompt — keeps prefill bounded.
pub const MAX_CLUSTER_TOKENS: usize = 1200;
/// Generated summary length cap per cluster.
pub const MAX_SUMMARY_TOKENS: u32 = 300;
/// Final merge output cap.
pub const MAX_MERGE_TOKENS: u32 = 500;

/// Truncate `text` to roughly `max_tokens` (≈3 chars/token Thai, 4 chars/token EN).
/// Keeps opening + closing context — middle is elided with `[...]`.
pub fn truncate_to_tokens(text: &str, max_tokens: usize) -> String {
    let char_limit = max_tokens * 3;
    let total = text.chars().count();
    if total <= char_limit {
        return text.to_string();
    }
    let keep = char_limit / 2;
    let chars: Vec<char> = text.chars().collect();
    let first: String = chars[..keep].iter().collect();
    let last: String = chars[total - keep..].iter().collect();
    format!("{first}\n[...]\n{last}")
}

/// Cluster summary prompt — tuned for Thai IT meetings (opt-spec §3.2).
/// Numbers rules so the model treats them as a hard checklist.
pub fn build_cluster_prompt(
    cluster_text: &str,
    cluster_idx: usize,
    keywords: &[&str],
    action_items: &[&str],
) -> String {
    let kw_str = keywords.join(", ");
    let action_str = if action_items.is_empty() {
        "ไม่พบ".to_string()
    } else {
        action_items.join(", ")
    };
    let body = truncate_to_tokens(cluster_text, MAX_CLUSTER_TOKENS);
    format!(
        "<|im_start|>system\n\
         คุณเป็นผู้ช่วยสรุปการประชุมด้านเทคโนโลยี\n\
         กฎสำคัญ:\n\
         1. สรุปเป็นภาษาไทย ไม่เกิน 3 ประโยค\n\
         2. คงคำศัพท์เทคนิคภาษาอังกฤษไว้ตามเดิม: {kw_str}\n\
         3. ระบุ action items ที่พบโดยขึ้นต้นด้วย '→'\n\
         <|im_end|>\n\
         <|im_start|>user\n\
         หัวข้อที่ {idx}: (action items ที่พบ: {action_str})\n\n\
         {body}\n\
         <|im_end|>\n\
         <|im_start|>assistant\n",
        idx = cluster_idx + 1,
    )
}

/// Final merge prompt — combines per-cluster summaries into meeting minutes.
pub fn build_merge_prompt(cluster_summaries: &[String]) -> String {
    let numbered = cluster_summaries
        .iter()
        .enumerate()
        .map(|(i, s)| format!("{}. {}", i + 1, s))
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "<|im_start|>system\n\
         รวมสรุปย่อยเป็น Meeting Minutes ภาษาไทย\n\
         รูปแบบ: สรุปทั่วไป 2 ประโยค + Action Items แบบ bullet\n\
         คงคำศัพท์ภาษาอังกฤษไว้ตามเดิม\n\
         <|im_end|>\n\
         <|im_start|>user\n\
         {numbered}\n\
         <|im_end|>\n\
         <|im_start|>assistant\n",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn llama_model_params_size() {
        assert_eq!(std::mem::size_of::<LlamaModelParams>(), 72,
            "LlamaModelParams size mismatch");
    }

    #[test]
    fn llama_context_params_size() {
        assert_eq!(std::mem::size_of::<LlamaContextParams>(), 136,
            "LlamaContextParams size mismatch");
    }

    #[test]
    fn llama_batch_size() {
        assert_eq!(std::mem::size_of::<LlamaBatch>(), 56,
            "LlamaBatch size mismatch");
    }

    #[test]
    fn llama_sampler_chain_params_size() {
        assert_eq!(std::mem::size_of::<LlamaSamplerChainParams>(), 1,
            "LlamaSamplerChainParams size mismatch");
    }

    #[test]
    fn chatml_prompt_structure() {
        let text = "ทีมจะ deploy server ใหม่";
        let prompt = build_chatml_prompt(text);
        assert!(prompt.contains("<|im_start|>system"));
        assert!(prompt.contains("<|im_end|>"));
        assert!(prompt.contains("<|im_start|>user"));
        assert!(prompt.contains("<|im_start|>assistant"));
        assert!(prompt.contains(text));
        assert!(prompt.contains("ภาษาไทย"));
        assert!(prompt.contains("deploy"));
        let sys_pos = prompt.find("<|im_start|>system").unwrap();
        let usr_pos = prompt.find("<|im_start|>user").unwrap();
        let ast_pos = prompt.find("<|im_start|>assistant").unwrap();
        assert!(sys_pos < usr_pos && usr_pos < ast_pos);
    }

    #[test]
    #[ignore = "requires libllama.so + model at runtime"]
    fn llama_generate_smoke() {
        let model = std::env::var("AMA_LLAMA_MODEL")
            .unwrap_or_else(|_| "dist/models/llm/qwen2.5-0.5b-instruct-q4_k_m.gguf".to_string());
        let ctx = LlamaContext::new(&model, 512).expect("model load failed");
        let text = "ทีมตกลงจะ deploy server ใหม่";
        let prompt = build_chatml_prompt(text);
        let output = ctx.generate(&prompt, 32).expect("generate failed");
        assert!(!output.is_empty());
    }
}
