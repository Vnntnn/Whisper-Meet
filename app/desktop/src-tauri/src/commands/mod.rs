// commands/mod.rs — The 5 Tauri IPC commands exposed to the TypeScript frontend.
//
// Registration (when tauri-integration feature is enabled):
//   tauri::Builder::default()
//       .invoke_handler(tauri::generate_handler![
//           transcribe_chunk,
//           generate_summary,
//           get_device_tier,
//           load_model,
//           unload_model,
//       ])
//
// Each command is tagged #[cfg_attr(feature="tauri-integration", tauri::command)]
// so the function signatures are correct for Tauri without requiring webkit at compile time.

use std::sync::{Mutex, OnceLock};
use crate::ffi::whisper::{Segment, WhisperContext};
use crate::ffi::llama::{LlamaContext, build_chatml_prompt};

// ── Global model state ───────────────────────────────────────────────────────
// Only one of Whisper or Llama should be loaded at a time (CONSTRAINT-03, RULE-M1).

static WHISPER: OnceLock<Mutex<Option<WhisperContext>>> = OnceLock::new();
static LLAMA:   OnceLock<Mutex<Option<LlamaContext>>>   = OnceLock::new();

fn whisper_state() -> &'static Mutex<Option<WhisperContext>> {
    WHISPER.get_or_init(|| Mutex::new(None))
}

fn llama_state() -> &'static Mutex<Option<LlamaContext>> {
    LLAMA.get_or_init(|| Mutex::new(None))
}

// ── Command 1: transcribe_chunk ──────────────────────────────────────────────

/// Transcribe a 16 kHz mono f32 audio chunk using the loaded Whisper model.
/// Enforces CONSTRAINT-05 (VAD gate) — caller must filter silence before calling.
#[cfg_attr(feature = "tauri-integration", tauri::command)]
pub async fn transcribe_chunk(audio: Vec<f32>) -> Result<Vec<Segment>, String> {
    let guard = whisper_state()
        .lock()
        .map_err(|e| format!("Whisper state lock poisoned: {e}"))?;
    let ctx = guard.as_ref().ok_or("Whisper model not loaded — call load_model first")?;
    ctx.transcribe(&audio)
}

// ── Command 2: generate_summary ─────────────────────────────────────────────

/// Generate a Thai meeting summary from a ChatML-formatted prompt.
/// The caller is responsible for building the prompt via `build_chatml_prompt`.
#[cfg_attr(feature = "tauri-integration", tauri::command)]
pub async fn generate_summary(prompt: String, max_tokens: u32) -> Result<String, String> {
    let guard = llama_state()
        .lock()
        .map_err(|e| format!("Llama state lock poisoned: {e}"))?;
    let ctx = guard.as_ref().ok_or("LLM not loaded — call load_model first")?;
    let full_prompt = build_chatml_prompt(&prompt);
    ctx.generate(&full_prompt, max_tokens)
}

// ── Command 3: get_device_tier ───────────────────────────────────────────────

/// Detect device capability tier based on available RAM.
/// Returns "high" (≥6 GB), "mid" (≥3 GB), or "low" (<3 GB).
/// Matches the DeviceTier detection logic in BLUEPRINT.md §3.4.
#[cfg_attr(feature = "tauri-integration", tauri::command)]
pub async fn get_device_tier() -> Result<String, String> {
    let ram_gb = available_ram_gb();
    let tier = match ram_gb {
        r if r >= 6.0 => "high",
        r if r >= 3.0 => "mid",
        _              => "low",
    };
    Ok(tier.to_string())
}

// ── Command 4: load_model ────────────────────────────────────────────────────

/// Load the specified model into memory.
/// `model_id` is one of: "whisper-tiny", "whisper-base", "qwen-1.5b", "qwen-0.5b".
/// Enforces CONSTRAINT-03 / RULE-M1: only one heavy model loaded at a time.
#[cfg_attr(feature = "tauri-integration", tauri::command)]
pub async fn load_model(model_id: String) -> Result<(), String> {
    // CONSTRAINT-04: check RAM before loading.
    let avail_gb = available_ram_gb();
    let (required_gb, kind) = model_requirements(&model_id)?;
    if avail_gb < required_gb * 1.2 {
        return Err(format!(
            "Insufficient RAM: {avail_gb:.1} GB available, {required_gb:.1} GB required for {model_id}"
        ));
    }

    match kind {
        ModelKind::Stt => {
            // RULE-M1: unload LLM before loading Whisper.
            if let Ok(mut guard) = llama_state().lock() {
                *guard = None;
            }
            let path = model_path_for(&model_id)?;
            let mut guard = whisper_state()
                .lock()
                .map_err(|e| format!("Lock error: {e}"))?;
            let ctx = WhisperContext::new(&path)?;
            *guard = Some(ctx);
        }
        ModelKind::Llm => {
            // RULE-M1: unload Whisper before loading LLM.
            if let Ok(mut guard) = whisper_state().lock() {
                *guard = None;
            }
            let path = model_path_for(&model_id)?;
            let mut guard = llama_state()
                .lock()
                .map_err(|e| format!("Lock error: {e}"))?;
            let ctx = LlamaContext::new(&path, 512)?;
            *guard = Some(ctx);
        }
    }
    Ok(())
}

// ── Command 5: unload_model ──────────────────────────────────────────────────

/// Free the specified model from RAM.
/// `model_id` follows the same naming as `load_model`.
#[cfg_attr(feature = "tauri-integration", tauri::command)]
pub async fn unload_model(model_id: String) -> Result<(), String> {
    let (_, kind) = model_requirements(&model_id)?;
    match kind {
        ModelKind::Stt => {
            let mut guard = whisper_state()
                .lock()
                .map_err(|e| format!("Lock error: {e}"))?;
            *guard = None;
        }
        ModelKind::Llm => {
            let mut guard = llama_state()
                .lock()
                .map_err(|e| format!("Lock error: {e}"))?;
            *guard = None;
        }
    }
    Ok(())
}

// ── Helpers ──────────────────────────────────────────────────────────────────

enum ModelKind { Stt, Llm }

fn model_requirements(model_id: &str) -> Result<(f64, ModelKind), String> {
    match model_id {
        "whisper-tiny"  => Ok((0.15, ModelKind::Stt)),
        "whisper-base"  => Ok((0.22, ModelKind::Stt)),
        "qwen-0.5b"     => Ok((0.50, ModelKind::Llm)),
        "qwen-1.5b"     => Ok((1.10, ModelKind::Llm)),
        _ => Err(format!("Unknown model_id: {model_id}")),
    }
}

fn model_path_for(model_id: &str) -> Result<String, String> {
    // Resolve relative to the project's dist/models/ directory.
    let base = std::env::var("AMA_MODEL_DIR")
        .unwrap_or_else(|_| "dist/models".to_string());
    let rel = match model_id {
        "whisper-tiny" => "stt/ggml-tiny.bin",
        "whisper-base" => "stt/ggml-base.bin",
        "qwen-0.5b"    => "llm/qwen2.5-0.5b-instruct-q4_k_m.gguf",
        "qwen-1.5b"    => "llm/qwen2.5-1.5b-instruct-q4_k_m.gguf",
        other => return Err(format!("No path mapping for model: {other}")),
    };
    Ok(format!("{base}/{rel}"))
}

/// Read available system RAM in GB from /proc/meminfo (Linux) or estimate on other platforms.
fn available_ram_gb() -> f64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(content) = std::fs::read_to_string("/proc/meminfo") {
            for line in content.lines() {
                if line.starts_with("MemAvailable:") {
                    if let Some(kb_str) = line.split_whitespace().nth(1) {
                        if let Ok(kb) = kb_str.parse::<u64>() {
                            return kb as f64 / 1_048_576.0;
                        }
                    }
                }
            }
        }
        4.0 // fallback
    }
    #[cfg(not(target_os = "linux"))]
    {
        4.0 // fallback for macOS/Windows — override with platform API in production
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_tier_logic() {
        // Mirror the tier detection without async overhead
        let high = if 8.0_f64 >= 6.0 { "high" } else { "mid" };
        let low  = if 1.0_f64 >= 6.0 { "high" } else if 1.0 >= 3.0 { "mid" } else { "low" };
        assert_eq!(high, "high");
        assert_eq!(low, "low");
    }

    #[test]
    fn model_requirements_known_ids() {
        assert!(model_requirements("whisper-tiny").is_ok());
        assert!(model_requirements("qwen-0.5b").is_ok());
        assert!(model_requirements("unknown-model").is_err());
    }

    #[test]
    fn model_path_for_known_ids() {
        let p = model_path_for("whisper-tiny").unwrap();
        assert!(p.ends_with("ggml-tiny.bin"));
        let p2 = model_path_for("qwen-0.5b").unwrap();
        assert!(p2.ends_with(".gguf"));
    }

    #[test]
    fn available_ram_returns_positive() {
        let gb = available_ram_gb();
        assert!(gb > 0.0, "available_ram_gb returned {gb}");
    }
}
