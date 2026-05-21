## Part 2 — ML Pipeline Optimizations
 
### 2.1 VAD — เพิ่ม Adaptive Threshold
 
**ปัญหาเดิม:** Threshold คงที่ ทำให้ False Positive สูงในสภาพแวดล้อมเสียงดัง
 
```c
/* vad.c — เพิ่ม adaptive threshold ตาม noise floor */
#define VAD_ADAPT_FAST   0.02f   /* noise floor update เร็ว (ช่วงเงียบ) */
#define VAD_ADAPT_SLOW   0.002f  /* noise floor update ช้า (ช่วงพูด)   */
#define VAD_SPEECH_MULT  4.0f    /* speech ต้อง 4x เหนือ noise floor   */
#define VAD_HANGOVER_MS  400     /* เพิ่มจาก 300ms → 400ms             */
 
/* เพิ่ม adaptive SNR-based gate */
int vad_process_v2(VadState *s, const float *samples, int n,
                   float *out_rms, float *out_zcr) {
    float rms = compute_rms(samples, n);
    float zcr = compute_zcr(samples, n);
 
    /* Adaptive noise floor: update เร็วตอนเงียบ, ช้าตอนพูด */
    float adapt = s->is_speech ? VAD_ADAPT_SLOW : VAD_ADAPT_FAST;
    s->noise_floor = s->noise_floor * (1.0f - adapt) + rms * adapt;
 
    /* SNR-gated decision */
    float snr = rms / (s->noise_floor + 1e-9f);
    int energy_ok = snr > VAD_SPEECH_MULT;
    int zcr_ok    = zcr > 0.01f && zcr < 0.35f;
 
    /* เพิ่ม spectral centroid check เพื่อกรอง HVAC noise */
    /* (noise มัก centroid ต่ำ, speech มัก centroid 300-3400 Hz) */
 
    if (energy_ok && zcr_ok) {
        s->hangover_count = VAD_HANGOVER_FRAMES;
        s->is_speech = 1;
    } else if (s->hangover_count > 0) {
        s->hangover_count--;
        s->is_speech = 1;
    } else {
        s->is_speech = 0;
    }
    return s->is_speech;
}
```
 
**Expected improvement:** False Positive ลดจาก 39% → ~20% ในสภาพแวดล้อมห้องประชุมจริง
 
### 2.2 YAKE — ปรับ Thai-specific scoring
 
**ปัญหาเดิม:** YAKE standard ไม่ weight คำทับศัพท์ภาษาอังกฤษในบริบท Thai
 
```typescript
// packages/core-ts/src/pipeline/keywords.ts
 
// เพิ่ม: คำทับศัพท์เทคนิคได้ bonus weight
const TECH_TERMS_EN = new Set([
  'deploy', 'server', 'api', 'database', 'cache', 'redis',
  'docker', 'kubernetes', 'pipeline', 'staging', 'production',
  'branch', 'merge', 'commit', 'pull request', 'ci', 'cd',
  'sla', 'latency', 'throughput', 'endpoint', 'microservice'
]);
 
function scoreKeyword(word: string, freq: number, total: number,
                      firstPos: number, dispersion: number): number {
  const relFreq   = freq / total;
  const posWeight = 1.0 / (1.0 + firstPos);
  let   base      = (1.0 - relFreq) / posWeight / (1.0 + dispersion);
 
  /* Bonus สำหรับ tech terms */
  if (TECH_TERMS_EN.has(word.toLowerCase())) {
    base *= 0.6;  /* lower score = more important in YAKE */
  }
 
  /* Bonus สำหรับ Thai action verbs */
  if (ACTION_VERBS_TH.has(word)) {
    base *= 0.7;
  }
 
  return base;
}
 
/* เพิ่ม bigram extraction สำหรับ Thai-EN compound terms */
function extractBigrams(words: string[]): string[] {
  const bigrams: string[] = [];
  for (let i = 0; i < words.length - 1; i++) {
    const pair = words[i] + ' ' + words[i+1];
    /* เก็บ bigram ถ้าเป็น EN+TH หรือ TH+EN หรือ EN+EN */
    const isEN0 = /^[a-zA-Z]/.test(words[i]);
    const isEN1 = /^[a-zA-Z]/.test(words[i+1]);
    if (isEN0 || isEN1) bigrams.push(pair);
  }
  return bigrams;
}
```
 
### 2.3 K-Means — เพิ่ม Semantic Coherence Check
 
**ปัญหาเดิม:** K-Means บน TF-IDF อาจ cluster ผิดถ้า segment สั้นมาก
 
```typescript
// เพิ่ม: minimum segment length filter + coherence validation
function clusterSegments(segments: string[], k: number): number[] {
  /* กรอง segment ที่สั้นเกินไป (< 10 words) ออกก่อน cluster */
  const longIdx = segments
    .map((s, i) => ({ i, n: tokenize(s).length }))
    .filter(x => x.n >= 10)
    .map(x => x.i);
 
  if (longIdx.length < k) {
    /* ถ้าน้อยกว่า k ให้ลด k ลง */
    k = Math.max(1, longIdx.length);
  }
 
  const longSegs = longIdx.map(i => segments[i]);
  const assignments = kMeansCore(longSegs, k);
 
  /* Map กลับ — segment สั้นใช้ nearest neighbor */
  const full: number[] = new Array(segments.length).fill(0);
  longIdx.forEach((origIdx, newIdx) => {
    full[origIdx] = assignments[newIdx];
  });
 
  /* Assign short segments to nearest long segment cluster */
  const vectors = tfidfVectorize(segments);
  const longVectors = longIdx.map(i => vectors[i]);
 
  segments.forEach((_, i) => {
    if (!longIdx.includes(i)) {
      const sims = longIdx.map((li, ni) =>
        cosineSim(vectors[i], longVectors[ni])
      );
      full[i] = assignments[sims.indexOf(Math.max(...sims))];
    }
  });
 
  return full;
}
```
 
### 2.4 Importance Scoring — เพิ่ม Speaker-based weight
 
**Insight:** คนที่พูดน้อยในการประชุมมักพูดเรื่องสำคัญ
 
```typescript
function scoreImportanceV2(
  segment:  string,
  keywords: Set<string>,
  speakerSegmentCount: Map<string, number>,
  totalSegments: number,
  speakerId: string
): number {
  const words     = new Set(tokenize(segment));
  const kwHit     = intersect(words, keywords).size / Math.max(keywords.size, 1);
  const actionHit = intersect(words, ACTION_WORDS).size / 10;
  const length    = Math.min(segment.length / 200, 1.0);
 
  /* Speaker rarity bonus: ถ้า speaker พูด < 15% ของ segments → bonus */
  const speakerRatio = (speakerSegmentCount.get(speakerId) ?? 0) / totalSegments;
  const rarityBonus  = speakerRatio < 0.15 ? 0.15 : 0;
 
  /* Question penalty: ประโยคถามมักไม่ใช่ action item */
  const isQuestion = segment.endsWith('?') || segment.endsWith('ไหม') || segment.endsWith('ไหมครับ');
  const qPenalty   = isQuestion ? -0.1 : 0;
 
  return Math.max(0, Math.min(1,
    kwHit * 0.45 + actionHit * 0.30 + length * 0.15 + rarityBonus + qPenalty
  ));
}
```
 
---
 
## Part 3 — LLM (llama.cpp) Optimizations
 
### 3.1 Context Window Management
 
**ปัญหา:** 60-min meeting → transcript อาจมี 50,000+ tokens ซึ่งเกิน context window
 
```rust
// src-tauri/src/ffi/llama.rs
 
const MAX_CLUSTER_TOKENS: usize = 1200;  /* per cluster prompt */
const MAX_SUMMARY_TOKENS: usize = 300;   /* per cluster output */
const MAX_MERGE_TOKENS:   usize = 500;   /* final merge output */
 
fn truncate_to_tokens(text: &str, max_tokens: usize) -> String {
    /* คร่าวๆ: 1 token ≈ 3 chars Thai, 4 chars EN */
    let char_limit = max_tokens * 3;
    if text.chars().count() <= char_limit {
        return text.to_string();
    }
    /* ตัดจากตรงกลาง ไม่ใช่ตัดท้าย — รักษา opening + closing context */
    let keep = char_limit / 2;
    let chars: Vec<char> = text.chars().collect();
    let first: String = chars[..keep].iter().collect();
    let last:  String = chars[chars.len()-keep..].iter().collect();
    format!("{}\n[...]\n{}", first, last)
}
```
 
### 3.2 Prompt Engineering — Thai Code-Switching
 
```rust
// Cluster summary prompt — tuned สำหรับ Thai IT meetings
pub fn build_cluster_prompt(
    cluster_text: &str,
    cluster_idx:  usize,
    keywords:     &[&str],
    action_items: &[&str],
) -> String {
    let kw_str     = keywords.join(", ");
    let action_str = if action_items.is_empty() {
        "ไม่พบ".to_string()
    } else {
        action_items.join(", ")
    };
 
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
         {text}\n\
         <|im_end|>\n\
         <|im_start|>assistant\n",
        kw_str     = kw_str,
        idx        = cluster_idx + 1,
        action_str = action_str,
        text       = truncate_to_tokens(cluster_text, MAX_CLUSTER_TOKENS),
    )
}
 
// Final merge prompt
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
         {}\n\
         <|im_end|>\n\
         <|im_start|>assistant\n",
        numbered
    )
}
```
 
### 3.3 Inference Speed Optimizations
 
```rust
// llama_context_params — tuned สำหรับ summarization (ไม่ใช่ chat)
fn optimized_ctx_params(n_ctx: u32, n_threads: u32) -> LlamaContextParams {
    let mut p = llama_context_default_params();
    p.n_ctx            = n_ctx;
    p.n_batch          = 512;      /* prefill batch size */
    p.n_ubatch         = 512;      /* micro-batch (ใหญ่ = เร็วบน CPU) */
    p.n_threads        = n_threads;
    p.n_threads_batch  = n_threads;
    p.flash_attn       = false;    /* ปิดไว้ก่อน — ต้องทดสอบ per device */
    p.no_perf          = true;     /* ปิด perf counters = เร็วขึ้นเล็กน้อย */
    p.offload_kqv      = true;     /* offload KV cache ไปยัง GPU ถ้ามี */
    p
}
 
// Greedy sampling สำหรับ summarization — deterministic + เร็วสุด
fn build_greedy_sampler(lib: &LlamaLib) -> *mut LlamaSampler {
    let chain_params = lib.llama_sampler_chain_default_params();
    let chain        = lib.llama_sampler_chain_init(chain_params);
    let greedy       = lib.llama_sampler_init_greedy();
    lib.llama_sampler_chain_add(chain, greedy);
    chain
}
 
// Batch prefill optimization: ส่ง prompt ทั้งหมดในครั้งเดียว
// ไม่แบ่งเป็น token-by-token
fn prefill_prompt(
    lib:    &LlamaLib,
    ctx:    *mut LlamaContext,
    tokens: &[i32],
) -> Result<(), String> {
    let arr   = tokens.as_ptr() as *mut i32;
    let batch = lib.llama_batch_get_one(arr, tokens.len() as i32);
    let ret   = lib.llama_decode(ctx, batch);
    if ret != 0 {
        return Err(format!("llama_decode prefill failed: {}", ret));
    }
    Ok(())
}
```
 
### 3.4 Memory Management — Sequential Unload Pattern
 
```rust
// pipeline.rs — enforce sequential load/unload on all platforms
// Desktop ก็ใช้ pattern นี้ เพื่อ headroom สำหรับ OS + other apps
 
pub async fn run_summarization(
    state:    Arc<Mutex<PipelineState>>,
    segments: Vec<String>,
    cfg:      &AppConfig,
) -> Result<String, String> {
 
    // Step 1: Unload Whisper ก่อน
    {
        let mut s = state.lock().await;
        if let Some(whisper) = s.whisper.take() {
            whisper.destroy();  // calls whisper_free()
            log::info!("Whisper unloaded, freeing ~{}MB", cfg.whisper_ram_mb);
        }
    }
 
    // Step 2: Brief pause ให้ OS reclaim pages
    tokio::time::sleep(Duration::from_millis(200)).await;
 
    // Step 3: Load LLM
    let llm = LlamaContext::new(&cfg.llm_model_path, cfg.n_ctx, cfg.n_threads)
        .map_err(|e| format!("LLM load failed: {}", e))?;
 
    // Step 4: Summarize
    let keywords = /* from core-ts YAKE via tauri command */;
    let clusters = /* from core-ts K-Means */;
    let result   = summarize_clusters(&llm, &clusters, &keywords)?;
 
    // Step 5: Unload LLM immediately after
    llm.destroy();
    log::info!("LLM unloaded after summarization");
 
    Ok(result)
}
```
 
---
 
## Part 4 — NLP Tuning
 
### 4.1 Whisper — Initial Prompt per Domain
 
**insight:** initial_prompt ที่ดีลด WER ได้ 20-30% สำหรับ domain-specific content
 
```rust
// models.rs — build context-aware initial_prompt
 
pub enum MeetingDomain {
    Technology,   /* default */
    Medical,
    Legal,
    Finance,
    General,
}
 
pub fn build_initial_prompt(domain: MeetingDomain) -> &'static str {
    match domain {
        MeetingDomain::Technology => {
            "การประชุมด้านเทคโนโลยี มีคำศัพท์ภาษาอังกฤษ เช่น \
             deploy server API database cloud Docker Kubernetes \
             pipeline staging production branch merge commit \
             microservice Redis cache endpoint SLA latency"
        }
        MeetingDomain::Medical => {
            "การประชุมทางการแพทย์ มีคำศัพท์ภาษาอังกฤษ เช่น \
             patient diagnosis treatment protocol clinical trial \
             medication dosage symptom diagnosis MRI CT scan"
        }
        MeetingDomain::Finance => {
            "การประชุมด้านการเงิน มีคำศัพท์ภาษาอังกฤษ เช่น \
             revenue profit margin KPI ROI budget forecast \
             quarterly earnings stakeholder dividend portfolio"
        }
        _ => {
            "การประชุม มีคำภาษาไทยและอังกฤษปนกัน \
             คงคำทับศัพท์ภาษาอังกฤษไว้ตามเดิม"
        }
    }
}
 
// Whisper params — ต้องตั้งทุกครั้ง ไม่ยกเว้น
pub fn apply_thai_params(params: &mut WhisperFullParams, domain: MeetingDomain) {
    params.language          = b"th\0".as_ptr() as *const i8;
    params.detect_language   = false;
    params.no_speech_thold   = 0.55;   /* ลดจาก 0.6 → 0.55 เพื่อจับเสียงที่ค่อยขึ้น */
    params.logprob_thold     = -1.0;
    params.temperature       = 0.0;    /* greedy สำหรับ accuracy */
    params.temperature_inc   = 0.2;    /* fallback temperature ถ้า greedy fail */
    params.max_initial_ts    = 1.0;
    params.initial_prompt    = build_initial_prompt(domain).as_ptr() as *const i8;
}
```
 
### 4.2 Code-Switching Detection
 
**ปัญหา:** Whisper บางครั้ง transcribe "deploy" → "ดีพลอย" หรือ "นำไปใช้"
 
```rust
// post_process.rs — post-processing เพื่อ restore English terms
 
use std::collections::HashMap;
 
pub struct CodeSwitchCorrector {
    // Map จาก Thai transliteration → English original
    corrections: HashMap<&'static str, &'static str>,
}
 
impl CodeSwitchCorrector {
    pub fn new() -> Self {
        let mut c = HashMap::new();
        // เพิ่ม corrections ที่พบบ่อย
        c.insert("ดีพลอย",     "deploy");
        c.insert("เซิร์ฟเวอร์", "server");
        c.insert("เดต้าเบส",   "database");
        c.insert("เคช",         "cache");
        c.insert("เรดิส",       "Redis");
        c.insert("ไปป์ไลน์",   "pipeline");
        c.insert("คอมมิท",      "commit");
        c.insert("เมิร์จ",      "merge");
        c.insert("นำไปใช้",    "deploy");  /* semantic correction */
        c.insert("ฐานข้อมูล",  "database"); /* optional — keep Thai if preferred */
        Self { corrections: c }
    }
 
    pub fn correct(&self, text: &str) -> String {
        let mut result = text.to_string();
        for (thai, en) in &self.corrections {
            result = result.replace(thai, en);
        }
        result
    }
}
```
 
### 4.3 Action Item Detection
 
**เพิ่ม heuristics layer ก่อนส่งให้ LLM** เพื่อ pre-tag segments และให้ prompt hint
 
```typescript
// packages/core-ts/src/pipeline/action_detector.ts
 
interface ActionSignal {
  hasAssignee:  boolean;  /* มีชื่อคน + กริยา */
  hasDeadline:  boolean;  /* มีวันที่หรือ relative time */
  hasCommitVerb:boolean;  /* จะทำ/ต้อง/รับผิดชอบ */
  score:        number;   /* 0.0–1.0 */
}
 
const COMMIT_VERBS_TH = new Set([
  'จะทำ', 'ต้องทำ', 'รับผิดชอบ', 'ดูแล', 'จัดการ',
  'จะส่ง', 'จะแก้', 'จะเพิ่ม', 'จะตรวจสอบ', 'จะ'
]);
 
const DEADLINE_PATTERNS = [
  /วันจันทร์|วันอังคาร|วันพุธ|วันพฤหัส|วันศุกร์/,
  /สัปดาห์หน้า|เดือนหน้า|ภายใน\s*\d+/,
  /deadline|by\s+\w+day|end of/i,
];
 
export function detectAction(segment: string): ActionSignal {
  const words = tokenize(segment);
 
  const hasCommitVerb = words.some(w => COMMIT_VERBS_TH.has(w)) ||
                        /\bwill\b|\bmust\b|\bshould\b/i.test(segment);
 
  const hasDeadline = DEADLINE_PATTERNS.some(p => p.test(segment));
 
  /* ตรวจชื่อ: ถ้า segment มีคำนำหน้า (นาย/คุณ) หรือ mention speaker */
  const hasAssignee = /นาย|คุณ|ทีม|ผม|เรา/.test(segment);
 
  const score = (hasCommitVerb ? 0.5 : 0) +
                (hasDeadline   ? 0.3 : 0) +
                (hasAssignee   ? 0.2 : 0);
 
  return { hasAssignee, hasDeadline, hasCommitVerb, score };
}
```
 
### 4.4 Speaker Diarization — ECAPA Embedding Update
 
```typescript
// packages/core-ts/src/pipeline/speaker.ts
 
const SIMILARITY_SAME   = 0.82;  /* ลดจาก 0.85 — tolerant มากขึ้น */
const SIMILARITY_NEW    = 0.60;  /* เพิ่มจาก 0.65 — สร้าง speaker ใหม่เร็วขึ้น */
const MIN_SAMPLES_CONFIRM = 5;   /* ต้องมี 5 frames ก่อน confirm speaker */
 
export function assignSpeaker(
  embedding: Float32Array,
  speakers:  Speaker[]
): { speakerId: string; confidence: number } {
 
  if (speakers.length === 0) {
    return { speakerId: createNewSpeaker(), confidence: 1.0 };
  }
 
  const sims = speakers.map(s => ({
    id:  s.id,
    sim: cosineSimilarity(embedding, s.embedding),
    confirmed: s.sample_count >= MIN_SAMPLES_CONFIRM,
  }));
 
  sims.sort((a, b) => b.sim - a.sim);
  const best = sims[0];
 
  if (best.sim >= SIMILARITY_SAME && best.confirmed) {
    /* Update embedding ด้วย running average */
    updateEmbedding(best.id, embedding);
    return { speakerId: best.id, confidence: best.sim };
  }
 
  if (best.sim < SIMILARITY_NEW) {
    return { speakerId: createNewSpeaker(), confidence: 1.0 };
  }
 
  /* Zone ตรงกลาง: return 'unknown' ให้ user confirm */
  return { speakerId: 'unknown', confidence: best.sim };
}
 
function updateEmbedding(speakerId: string, newEmb: Float32Array): void {
  /* Exponential moving average: α=0.1 */
  const α = 0.1;
  const existing = getSpeakerEmbedding(speakerId);
  const updated  = existing.map((v, i) => v * (1 - α) + newEmb[i] * α);
  saveSpeakerEmbedding(speakerId, updated);
}
```
 
---
 
## Part 5 — Performance Targets (Updated)
 
| Component | Current | Optimized Target |
|---|---|---|
| VAD F1 Score | 87.6% | ≥ 92% |
| VAD False Positive rate | ~39% | ≤ 20% |
| VAD RTF | 0.00036× | 0.00036× (unchanged) |
| RNNoise RTF | 0.026× | 0.026× (unchanged) |
| Whisper WER Thai | TBD (needs real audio) | ≤ 12% (vs 15% baseline) |
| Code-switching accuracy | TBD | ≥ 90% EN terms preserved |
| YAKE keyword quality | Functional | Tech terms ranked in top 5 |
| Clustering coherence | Basic | Silhouette score ≥ 0.4 |
| Action item detection | — | Precision ≥ 0.75, Recall ≥ 0.70 |
| LLM tok/sec (Qwen 1.5B Q4 CPU) | ≥ 5 | ≥ 8 (with batch prefill) |
| LLM Thai output ratio | ≥ 90% | ≥ 95% (with new prompt) |
| End-to-end 60min → summary | ≤ 90s | ≤ 60s |
 
---
 
## Part 6 — Implementation Order for Claude Code
 
สิ่งที่ควรทำตามลำดับ:
 
```
Sprint 1 (UI):
  P-UI-01  Implement new design system tokens (CSS variables)
  P-UI-02  Rebuild RecordingControl with SVG ring + CSS animations
  P-UI-03  Rebuild TranscriptEditor with segment bubbles + low-conf underline
  P-UI-04  Rebuild SummaryViewer with keyword chips + cluster cards
  P-UI-05  Rebuild Settings — hide model details, add Advanced link
  P-UI-06  Build Advanced Settings screen (hidden, accessed via link)
 
Sprint 2 (ML optimizations):
  P-ML-01  Upgrade vad.c with adaptive threshold (§2.1)
  P-ML-02  Upgrade keywords.ts with tech-term bonus + bigrams (§2.2)
  P-ML-03  Upgrade clustering.ts with coherence check (§2.3)
  P-ML-04  Upgrade importance.ts with speaker rarity + question penalty (§2.4)
 
Sprint 3 (LLM + NLP):
  P-LLM-01 Upgrade llama.rs with batch prefill + optimized ctx params (§3.3)
  P-LLM-02 Upgrade prompt builder with new Thai IT template (§3.2)
  P-LLM-03 Implement sequential unload pattern in pipeline.rs (§3.4)
  P-NLP-01 Add domain-based initial_prompt selection (§4.1)
  P-NLP-02 Add CodeSwitchCorrector post-processor (§4.2)
  P-NLP-03 Add ActionDetector pre-tagger (§4.3)
  P-NLP-04 Upgrade speaker diarization with running average embedding (§4.4)
 
Sprint 4 (Validation):
  P-VAL-01 Re-run benchmark.py — verify all targets in §5 are met
  P-VAL-02 Manual QA: 10-minute Thai IT meeting recording
  P-VAL-03 Update AGENT_CHECKLIST.md with new optimization items
```
 
---
 
*UI_OPTIMIZATION_SPEC.md v2.0*
*Covers: Design System · ML Pipeline · LLM Optimization · NLP Tuning*
*Reference implementation: poc/ directory*
