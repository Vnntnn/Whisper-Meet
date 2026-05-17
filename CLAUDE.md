# CLAUDE.md — AI Meeting Assistant (ama)
# Claude Code Context File · Read this COMPLETELY before any action

---

## ⚡ FIRST ACTION EVERY SESSION

Before writing code or running commands, do these 3 things:
1. Read `BLUEPRINT.md` — full architecture, constraints, phase specifications
2. Read `AGENT_CHECKLIST.md` — find first unchecked `[ ]` item
3. State out loud: "I am in Phase X. The next task is P[N]-[NN]: [description]"

Cannot determine current phase? Ask user before proceeding.

---

## Project Identity

**Product:** AI Meeting Assistant — record, transcribe, summarize meetings  
**Core promise:** 100% on-device. Zero bytes leave machine. Ever.  
**Monorepo root:** `ama/`  
**Primary language:** Thai + English code-switching (ภาษาไทยผสมอังกฤษ)

---

## 🔴 HARD CONSTRAINTS — Violation = Immediate Task Abort

Not guidelines. Violate any → STOP and report conflict.

```
CONSTRAINT-01  NO CLOUD PROCESSING
               Audio, transcripts, and summaries MUST NOT be sent to any
               external server or API. All inference is on-device.

CONSTRAINT-02  NO TELEMETRY
               No analytics, crash reporting to cloud, or personal data
               collection of any kind.

CONSTRAINT-03  SEQUENTIAL MODEL LOADING (MOBILE)
               Whisper and LLM MUST NOT be in RAM simultaneously on mobile.
               Pattern: load whisper → transcribe → unload → load llm → summarize → unload

CONSTRAINT-04  RAM BUDGET
               Before loading any model, check available RAM.
               If model_ram > available_ram × 0.6 → use fallback model.

CONSTRAINT-05  VAD GATE IS MANDATORY
               Audio MUST pass VAD before reaching Whisper.
               Chunks with speech_ratio < 5% MUST be discarded.

CONSTRAINT-06  OPEN SOURCE LICENSES ONLY
               Only BSD / MIT / Apache-2.0 licensed libraries.
               GPL is PROHIBITED.

CONSTRAINT-07  GRACEFUL DEGRADATION
               Every GPU acceleration path MUST have a CPU fallback.
               Never hard-fail due to missing GPU.

CONSTRAINT-08  RNNOISE WEIGHTS SOURCE
               Use ONLY rnnoise_data.c from werman/noise-suppression-for-voice.
               NEVER attempt to download from media.xiph.org (blocked).
```

---

## Tech Stack (Locked — Do Not Substitute)

| Layer | Technology | Why Locked |
|---|---|---|
| Desktop framework | Tauri v2 (Rust + React/TS) | Smallest binary, native OS access |
| Mobile framework | React Native 0.74+ New Architecture | JSI → direct C++ call |
| STT library | whisper.cpp (shared lib) | Only production-quality local STT |
| LLM library | llama.cpp (shared lib) | Only mature local LLM runtime |
| VAD | libvad.so (custom C99) | Validated in PoC: F1=87.6%, RTF=0.00036× |
| Noise suppression | librnnoise.so (xiph/rnnoise) | Validated in PoC: RTF=0.026× |
| Desktop audio | CPAL (Rust) | Cross-platform, 16kHz mono |
| State management | Zustand (TypeScript) | Lightweight, no boilerplate |
| Package manager | pnpm (workspace) | Speed + monorepo support |

**Default models:**
- STT: `ggml-tiny.bin` (75MB) or `ggml-base.bin` (145MB)
- LLM: `qwen2.5-1.5b-instruct-q4_k_m.gguf` (980MB)
- LLM fallback (low RAM): `qwen2.5-0.5b-instruct-q4_k_m.gguf` (390MB)

---

## Build Commands (Memorize These)

```bash
# Build all native C libs for current host platform
./scripts/build_native.sh

# Build only VAD
gcc -O2 -march=native -shared -fPIC -o dist/libvad.so native/vad/vad.c -lm

# Build only RNNoise (after weights are copied — see BLUEPRINT.md §6.2)
./scripts/build_rnnoise.sh

# Build whisper.cpp shared lib
cd native/whisper && cmake -B build -DBUILD_SHARED_LIBS=ON \
  -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=OFF \
  -DCMAKE_BUILD_TYPE=Release && cmake --build build -j$(nproc)

# Build llama.cpp shared lib
cd native/llama && cmake -B build -DBUILD_SHARED_LIBS=ON \
  -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
  -DLLAMA_BUILD_SERVER=OFF -DCMAKE_BUILD_TYPE=Release \
  && cmake --build build -j$(nproc) --target llama

# Run all unit tests
python -m pytest tests/unit/ -v --tb=short

# Run integration tests (requires model files)
python -m pytest tests/integration/ -v --tb=short

# TypeScript tests
pnpm --filter core-ts test

# Rust tests
cargo test -p ama-tauri

# Desktop dev mode
pnpm --filter desktop tauri dev

# Mobile (iOS)
pnpm --filter mobile run ios

# Mobile (Android)
pnpm --filter mobile run android

# Download models
python tools/model_downloader.py --stt tiny --llm qwen2.5-1.5b-q4 --verify-sha256
```

---

## Repository Layout (Critical Paths)

```
ama/
├── CLAUDE.md                  ← YOU ARE HERE
├── BLUEPRINT.md               ← Full architecture spec (read before coding)
├── AGENT_CHECKLIST.md         ← Task tracker (update after every task)
│
├── native/                    ← All C/C++ shared libraries
│   ├── vad/                   ← Custom VAD (vad.c, vad.h)
│   ├── rnnoise/               ← Git submodule: xiph/rnnoise
│   ├── whisper/               ← Git submodule: ggerganov/whisper.cpp
│   ├── llama/                 ← Git submodule: ggerganov/llama.cpp
│   └── speaker/               ← ECAPA-TDNN tiny speaker embedding
│
├── dist/                      ← Built .so/.dylib/.dll files go here
│
├── apps/
│   ├── desktop/               ← Tauri application
│   │   ├── src-tauri/src/     ← Rust backend
│   │   │   ├── ffi/           ← C lib bindings (whisper.rs, llama.rs, vad.rs, rnnoise.rs)
│   │   │   ├── audio.rs       ← CPAL audio capture
│   │   │   ├── pipeline.rs    ← Pipeline orchestration
│   │   │   └── models.rs      ← Model management
│   │   └── src/               ← React/TypeScript frontend
│   │       └── components/    ← RecordingControl, TranscriptEditor, SpeakerPanel,
│   │                             SummaryViewer, ModelManager
│   └── mobile/                ← React Native application
│       ├── android/cpp/       ← JNI bridge
│       └── ios/AmaCore/       ← Objective-C++ bridge
│
├── packages/
│   ├── core-ts/src/pipeline/  ← keywords.ts, clustering.ts, summarizer.ts
│   └── ui-shared/             ← Shared React components
│
├── tests/
│   ├── unit/                  ← test_vad.py, test_rnnoise.py, test_whisper_binding.py,
│   │                             test_llama_binding.py, test_summarizer.py
│   ├── integration/           ← test_full_pipeline.py, test_memory_budget.py
│   └── fixtures/              ← .wav files + reference transcripts
│
├── tools/
│   ├── model_downloader.py
│   ├── benchmark.py
│   └── wer_test.py
│
└── scripts/
    ├── build_native.sh
    ├── build_rnnoise.sh
    ├── build_native_android.sh
    └── build_native_ios.sh
```

---

## Agent Execution Rules (Summary)

Full rules in `BLUEPRINT.md §14`. Key rules:

```
RULE-A1  READ BLUEPRINT FIRST — before any code
RULE-A2  ONE PHASE AT A TIME — complete all [ ] in Phase N before Phase N+1
RULE-A3  NEVER MODIFY LOCKED TECH STACK
RULE-A4  STUB MODE FIRST — implement stub before real mode
RULE-A5  WRITE TESTS BEFORE CODE (TDD)
RULE-A6  VERIFY SHA-256 ON ALL DOWNLOADS
RULE-A7  LOG REASONING — not just results
RULE-A8  MEMORY LEAK = P0 BLOCKER
RULE-A9  NEVER SKIP ACCEPTANCE CRITERIA
RULE-A10 CONSTRAINT VIOLATION = TASK ABORT

RULE-C4  RNNOISE: only use werman/noise-suppression-for-voice weights
RULE-C5  WHISPER: always set language="th", detect_language=false, initial_prompt=[Thai+EN context]
RULE-M1  MOBILE: never load whisper + llama simultaneously
RULE-M2  MOBILE: always check RAM before model load
RULE-M3  ANDROID: build arm64-v8a primary, armeabi-v7a fallback only
```

---

## Before Every Commit (Non-Negotiable)

```bash
# 1. Unit tests must pass
python -m pytest tests/unit/ -v --tb=short
# Expected: all PASS, zero FAIL

# 2. No Rust warnings
cargo clippy -p ama-tauri -- -D warnings
# Expected: no output

# 3. TypeScript type check
pnpm --filter core-ts tsc --noEmit
# Expected: no errors

# 4. Memory leak check (if C code changed)
valgrind --leak-check=full --error-exitcode=1 \
  python -m pytest tests/unit/test_vad.py tests/unit/test_rnnoise.py
# Expected: "no leaks are possible"

# 5. Network audit (verify no cloud calls)
# Run app, then check: no outbound packets from process
```

---

## Whisper Configuration (Always Use This)

```c
// EVERY whisper transcription call must use these settings
params.language          = "th";
params.detect_language   = false;   // NEVER auto-detect (causes code-switching issues)
params.no_speech_thold   = 0.6f;   // reject silence/hallucinations
params.logprob_thold     = -1.0f;  // reject low-confidence output
params.initial_prompt    = "การประชุม มีคำภาษาไทยและอังกฤษ "
                           "เช่น deploy server API database cloud "
                           "จะมีคำศัพท์เทคนิคภาษาอังกฤษปนอยู่";
```

---

## LLM Prompt Template (Qwen ChatML Format)

```
<|im_start|>system
คุณเป็นผู้ช่วยสรุปการประชุม สรุปเป็นภาษาไทย
รักษาคำศัพท์เทคนิคภาษาอังกฤษไว้ตามเดิม เช่น deploy, server, API, database
ตอบสั้นกระชับ ไม่เกิน 3-4 ประโยค<|im_end|>
<|im_start|>user
{cluster_text}
<|im_end|>
<|im_start|>assistant
```

---

## Performance Targets (Must Not Regress)

| Component | Metric | Target |
|---|---|---|
| libvad.so | RTF | ≤ 0.001× |
| libvad.so | F1 Score | ≥ 80% |
| libvad.so | False Negatives | = 0 |
| librnnoise.so | RTF | ≤ 0.05× |
| whisper-tiny | RTF (CPU) | ≤ 0.5× |
| whisper-base | RTF (CPU) | ≤ 1.0× |
| whisper-base | WER (Thai) | ≤ 15% |
| LLM Qwen 1.5B Q4 | tok/sec (CPU) | ≥ 5 |
| Full pipeline | RTF (CPU) | ≤ 0.5× |
| Peak RAM (mobile) | Sequential load | ≤ 2 GB |

---

## Current Phase

<!-- UPDATE THIS EVERY TIME A PHASE CHANGES -->
**Active Phase:** Phase 0 — Infrastructure & Toolchain  
**Next Task:** P0-01 — Clone repo and initialize submodules  
**Checklist Reference:** `AGENT_CHECKLIST.md` → Phase 0 section

<!-- Phase history:
  Phase 0: Not started
  Phase 1: Not started
  Phase 2: Not started
  ...
-->

---

## PoC Validation Results (Already Proven — Build On These)

Validated in sandbox. Do not re-implement from scratch.

| Component | Status | Key Finding |
|---|---|---|
| libvad.so (C99) | ✅ Validated | F1=87.6%, FN=0, RTF=0.00036× |
| librnnoise.so | ✅ Validated | RTF=0.026×, binding pattern confirmed |
| libwhisper.so (v1.8.4) | ✅ Validated | Build + ctypes load confirmed |
| libllama.so (latest) | ✅ Validated | Build + ctypes load confirmed |
| YAKE keyword extraction | ✅ Validated | <2ms, correct Thai+EN keywords |
| K-Means clustering | ✅ Validated | <3ms, 14 segments → 4 clusters |
| Sequential pipeline | ✅ Validated | Peak RAM 1.2GB on 4GB machine |
| RNNoise weights source | ✅ Confirmed | Use werman/noise-suppression-for-voice |

Reference implementations (Python PoC, not production):
- `poc/audio_pipeline/bindings.py` — ctypes pattern for all 4 libs
- `poc/audio_pipeline/pipeline.py` — VAD→NS→Whisper orchestration
- `poc/llama_pipeline/llama_binding.py` — llama.cpp ctypes binding
- `poc/llama_pipeline/summarizer.py` — YAKE + K-Means + LLM pipeline
- `poc/audio_pipeline/rnnoise_binding.py` — RNNoise ctypes binding

Port patterns to Rust FFI (desktop) and C++ (mobile). No Python in production.