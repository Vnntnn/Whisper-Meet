// orchestration.rs — Sequential model load/unload pattern (opt-spec §3.4).
//
// CONSTRAINT-03: Whisper and Llama MUST NOT be in RAM simultaneously on mobile.
// Desktop benefits too: keeps OS + other apps responsive during summarization.
//
// Lifecycle:
//   1. Whisper drops (frees ~75-488 MB depending on model)
//   2. Brief pause for OS page reclaim
//   3. Llama loads
//   4. All cluster prompts run sequentially
//   5. Llama drops at end of scope (frees ~390-2300 MB)

use crate::ffi::llama::{
    build_cluster_prompt, build_merge_prompt, LlamaContext, MAX_MERGE_TOKENS, MAX_SUMMARY_TOKENS,
};
use crate::pipeline::Pipeline;
use std::thread;
use std::time::Duration;

/// Inputs to a summarization pass.
pub struct ClusterInput {
    pub text: String,
    pub keywords: Vec<String>,
    pub action_items: Vec<String>,
}

/// Configuration for the LLM phase.
pub struct SummarizationConfig {
    pub llm_model_path: String,
    pub n_ctx: u32,
    /// Milliseconds to sleep between whisper unload and llama load.
    /// 200ms is enough for the kernel to reclaim freed pages on Linux/macOS.
    pub unload_pause_ms: u64,
}

impl Default for SummarizationConfig {
    fn default() -> Self {
        Self {
            llm_model_path: String::new(),
            n_ctx: 2048,
            unload_pause_ms: 200,
        }
    }
}

/// Run cluster-by-cluster summarization, then merge.
///
/// Step order matters — unloading Whisper first guarantees the LLM has
/// the room it needs before allocating its (much larger) weights.
pub fn run_summarization(
    pipeline: &mut Pipeline,
    cfg: &SummarizationConfig,
    clusters: &[ClusterInput],
) -> Result<String, String> {
    if clusters.is_empty() {
        return Ok(String::new());
    }

    // Step 1 — release Whisper.
    pipeline.unload_whisper();

    // Step 2 — pause so the OS reclaims pages before the next big alloc.
    if cfg.unload_pause_ms > 0 {
        thread::sleep(Duration::from_millis(cfg.unload_pause_ms));
    }

    // Step 3 — load the LLM.
    let llm = LlamaContext::new(&cfg.llm_model_path, cfg.n_ctx)
        .map_err(|e| format!("LLM load failed: {e}"))?;

    // Step 4 — summarize each cluster.
    let mut summaries: Vec<String> = Vec::with_capacity(clusters.len());
    for (idx, cluster) in clusters.iter().enumerate() {
        let kw_refs: Vec<&str> = cluster.keywords.iter().map(|s| s.as_str()).collect();
        let action_refs: Vec<&str> = cluster.action_items.iter().map(|s| s.as_str()).collect();
        let prompt = build_cluster_prompt(&cluster.text, idx, &kw_refs, &action_refs);
        let summary = llm
            .generate(&prompt, MAX_SUMMARY_TOKENS)
            .map_err(|e| format!("cluster {idx} generation failed: {e}"))?;
        summaries.push(summary);
    }

    // Step 5 — merge summaries (skip if only one cluster).
    let final_minutes = if summaries.len() == 1 {
        summaries.remove(0)
    } else {
        let merge_prompt = build_merge_prompt(&summaries);
        llm.generate(&merge_prompt, MAX_MERGE_TOKENS)
            .map_err(|e| format!("merge generation failed: {e}"))?
    };

    // Step 6 — Drop unloads LLM here.
    drop(llm);

    Ok(final_minutes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cluster_input_empty_returns_empty() {
        let mut p = Pipeline::new(None, None, None);
        let cfg = SummarizationConfig::default();
        let out = run_summarization(&mut p, &cfg, &[]).unwrap();
        assert!(out.is_empty());
    }

    #[test]
    fn config_defaults() {
        let cfg = SummarizationConfig::default();
        assert_eq!(cfg.n_ctx, 2048);
        assert_eq!(cfg.unload_pause_ms, 200);
    }

    #[test]
    fn unload_whisper_is_idempotent() {
        let mut p = Pipeline::new(None, None, None);
        // No whisper context → no panic.
        p.unload_whisper();
        p.unload_whisper();
    }
}
