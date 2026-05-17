# AI Meeting Assistant — Production Blueprint
## Agent Execution Manual · Version 1.0

> **Purpose:** This document is the single source of truth for any AI Agent, developer, or automated system building the AI Meeting Assistant from zero to production. Every decision, constraint, fallback, and acceptance criterion is written here. No assumptions are permitted outside this document.

---

## Table of Contents

1. [Project Charter](#1-project-charter)
2. [Non-Negotiable Constraints](#2-non-negotiable-constraints)
3. [System Architecture](#3-system-architecture)
4. [Repository Structure](#4-repository-structure)
5. [Phase 0 — Infrastructure & Toolchain](#5-phase-0--infrastructure--toolchain)
6. [Phase 1 — Core C/C++ Libraries](#6-phase-1--core-cc-libraries)
7. [Phase 2 — Platform Bindings](#7-phase-2--platform-bindings)
8. [Phase 3 — Audio Pipeline](#8-phase-3--audio-pipeline)
9. [Phase 4 — ML/LLM Pipeline](#9-phase-4--mlllm-pipeline)
10. [Phase 5 — UI/UX Layer](#10-phase-5--uiux-layer)
11. [Phase 6 — Hardware Acceleration](#11-phase-6--hardware-acceleration)
12. [Phase 7 — Testing & Validation Gates](#12-phase-7--testing--validation-gates)
13. [Phase 8 — Release & Distribution](#13-phase-8--release--distribution)
14. [Agent Execution Rules](#14-agent-execution-rules)
15. [Decision Trees](#15-decision-trees)
16. [Acceptance Criteria Summary](#16-acceptance-criteria-summary)

---

## 1. Project Charter

### 1.1 Product Definition
Windsurf
**Name:** AI Meeting Assistant (codename: `ama`)  
**Tagline:** Record, transcribe, and summarize meetings — 100% on-device, zero cloud.  
**Target Users:** Teams and individuals in privacy-sensitive environments (legal, medical, corporate).

### 1.2 Core Value Proposition

| Feature | Description |
|---|---|
| 100% Local | Zero bytes of audio or text leave the device. Ever. |
| Cross-Platform Native | Windows, macOS, Linux (Tauri); iOS, Android (React Native) |
| Real-Time | STT chunking every 30s during meeting; no post-meeting lag |
| Thai + English | Handles code-switching naturally via `initial_prompt` tuning |
| Privacy-First UX | No account required, no telemetry, local storage only |

### 1.3 Technology Stack (Locked — Do Not Change Without Approval Gate)

```
Desktop (PC):
  Framework:    Tauri v2 (Rust + React/TypeScript)
  STT:          whisper.cpp (shared lib, ctypes from Rust via FFI)
  LLM:          llama.cpp (shared lib, Rust FFI)
  Audio I/O:    CPAL (cross-platform audio, Rust)

Mobile:
  Framework:    React Native 0.74+ (New Architecture — Fabric + TurboModules)
  Native Bridge: JSI → C++ directly (no old Bridge)
  STT/LLM:      Same C libs via Android JNI / iOS Objective-C++ wrapper
  Audio I/O:    react-native-audio-record (iOS AVAudioSession / Android AAudio)

Shared C/C++ Core (all platforms):
  VAD:          libvad.so     (custom C99, energy+ZCR, 16KB)
  NS:           librnnoise.so (xiph/rnnoise, neural, ~2.8MB)
  STT:          libwhisper.so (whisper.cpp, GGUF model)
  LLM:          libllama.so   (llama.cpp, GGUF model)
  Keyword:      Pure Python/Rust (YAKE-style, no model needed)
  Clustering:   Pure Python/Rust (TF-IDF + K-Means, no model needed)
```

### 1.4 Model Selection (Locked for MVP)

| Role | Model | Format | Size | RAM |
|---|---|---|---|---|
| STT — Fast | whisper-tiny | GGUF | 75 MB | ~150 MB |
| STT — Quality | whisper-base | GGUF | 145 MB | ~220 MB |
| LLM — Default | Qwen2.5-1.5B-Instruct | Q4_K_M GGUF | ~980 MB | ~1.1 GB |
| LLM — Fallback (low RAM) | Qwen2.5-0.5B-Instruct | Q4_K_M GGUF | ~390 MB | ~500 MB |

> **Agent Rule:** Never substitute models without updating this table and running the full Model Acceptance Test in Phase 7.

---

## 2. Non-Negotiable Constraints

These constraints override all other instructions. An Agent must refuse any task that violates them.

```
CONSTRAINT-01: NO CLOUD PROCESSING
  Audio samples, transcript text, and summary text MUST NOT be sent to any
  external server, API, or cloud service. All inference runs on-device.
  Violation: Immediate task abort.

CONSTRAINT-02: NO TELEMETRY
  The app MUST NOT collect usage analytics, crash reports (to cloud), or
  any personal data. Local-only error logging to file is permitted.

CONSTRAINT-03: SEQUENTIAL MODEL LOADING (MOBILE)
  On mobile, Whisper and LLM MUST NOT be loaded in RAM simultaneously.
  Load order: Whisper → transcribe chunk → unload → load LLM → summarize → unload.
  Exception: Devices with ≥ 8GB RAM may allow concurrent loading (detected at runtime).

CONSTRAINT-04: RAM BUDGET ENFORCEMENT
  Before loading any model, check available RAM.
  If (model_ram_required > available_ram * 0.6): fallback to smaller model.
  If no fallback available: show user dialog, do not crash.

CONSTRAINT-05: VAD GATE MANDATORY
  Audio MUST pass through VAD before reaching Whisper.
  Segments with speech_ratio < 5% MUST be skipped (not sent to Whisper).

CONSTRAINT-06: USER DATA LOCALITY
  All recordings, transcripts, and summaries stored in app-sandboxed directory.
  Never write to shared/public directories without explicit user action (export).

CONSTRAINT-07: GRACEFUL DEGRADATION
  Every hardware acceleration path (Metal, Vulkan, NNAPI, DirectML) MUST have
  a CPU fallback. Never hard-fail due to missing GPU.

CONSTRAINT-08: OPEN SOURCE LICENSES
  All C/C++ libraries must be BSD/MIT/Apache-2.0 licensed.
  GPL libraries are PROHIBITED (Tauri/React Native distribution incompatibility).
  Check: whisper.cpp (MIT ✅), llama.cpp (MIT ✅), rnnoise (BSD ✅), CPAL (Apache-2.0 ✅)
```

---

## 3. System Architecture

### 3.1 Full Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        USER INTERFACE                           │
│   React/TypeScript (Desktop: Tauri) / React Native (Mobile)    │
│   ┌──────────────┐ ┌──────────────┐ ┌─────────────────────┐   │
│   │ Recording    │ │ Transcript   │ │ Summary / Minutes   │   │
│   │ Control      │ │ Editor       │ │ Viewer              │   │
│   └──────┬───────┘ └──────┬───────┘ └──────────┬──────────┘   │
└──────────┼────────────────┼───────────────────┼───────────────┘
           │                │                   │
┌──────────▼────────────────▼───────────────────▼───────────────┐
│                    BRIDGE / BINDING LAYER                       │
│  Desktop: Rust FFI (tauri::command → unsafe extern "C")        │
│  Mobile:  JSI → C++ TurboModule → JNI (Android) / ObjC++ (iOS)│
└──────────┬────────────────────────────────────────────────────┘
           │
┌──────────▼────────────────────────────────────────────────────┐
│                   SHARED C/C++ CORE                             │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │              AUDIO PIPELINE (always-on, light)           │  │
│  │                                                          │  │
│  │  Microphone → [libvad.so] → [librnnoise.so] → Buffer    │  │
│  │               VAD Gate      Neural NS          30s chunks│  │
│  │               ~16KB, C99    ~2.8MB, RNN        float32   │  │
│  │               RTF: 0.00036x RTF: 0.026x                  │  │
│  └──────────────────────┬──────────────────────────────────┘  │
│                         │ (speech detected)                    │
│  ┌──────────────────────▼──────────────────────────────────┐  │
│  │              STT LAYER (on-demand, medium)               │  │
│  │                                                          │  │
│  │  [libwhisper.so] ← GGUF model (75-466MB)                │  │
│  │  whisper.cpp v1.8+, C API                                │  │
│  │  Thai initial_prompt, language="th"                      │  │
│  │  Output: [{start_ms, end_ms, text, speaker_id}]          │  │
│  └──────────────────────┬──────────────────────────────────┘  │
│                         │ (after chunk complete)               │
│  ┌──────────────────────▼──────────────────────────────────┐  │
│  │              ML PRE-FILTER (pure, no model)              │  │
│  │                                                          │  │
│  │  YAKE keyword extraction → importance scoring            │  │
│  │  TF-IDF vectorization → K-Means clustering (k=4)         │  │
│  │  Speaker diarization: cosine sim on ECAPA embeddings     │  │
│  └──────────────────────┬──────────────────────────────────┘  │
│                         │ (end of meeting / on-demand)         │
│  ┌──────────────────────▼──────────────────────────────────┐  │
│  │              LLM LAYER (on-demand, heavy)                │  │
│  │                                                          │  │
│  │  [libllama.so] ← GGUF model (390MB - 2.2GB)             │  │
│  │  llama.cpp latest, C API                                 │  │
│  │  Summarize per cluster → merge → final minutes           │  │
│  │  Sequential: load → generate → unload (mobile)           │  │
│  └─────────────────────────────────────────────────────────┘  │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │              HARDWARE ACCELERATION                       │  │
│  │  macOS/iOS: Metal (via ggml-metal.m)                    │  │
│  │  Android:   Vulkan → NNAPI fallback                      │  │
│  │  Windows:   DirectML → Vulkan → CPU fallback             │  │
│  │  Linux:     Vulkan → CPU fallback                        │  │
│  └─────────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────┘
           │
┌──────────▼───────────────────────────────────────────────────┐
│                    STORAGE LAYER (local only)                  │
│  /app-data/                                                    │
│  ├── models/stt/        ← whisper GGUF files                  │
│  ├── models/llm/        ← llama GGUF files                    │
│  └── meetings/          ← {audio.raw, transcript.json, summary.md} │
└──────────────────────────────────────────────────────────────┘
```

### 3.2 Data Flow — Frame Level (30ms cycle)

```
t=0ms:   Microphone captures 480 samples @ 16kHz (30ms frame)
t=1ms:   libvad.so processes frame → is_speech=true/false, RTF=0.00036x
t=2ms:   librnnoise.so denoises frame (if is_speech=true), RTF=0.026x
t=30ms:  Next frame begins
         ...
t=30000ms (30s): Chunk complete →
  IF speech_ratio > 5%:
    libwhisper.so transcribes chunk → text segments
    YAKE extracts keywords
    Speaker embedding assigns speaker_id
    UI displays transcript (user can edit)
  ELSE:
    Chunk discarded (VAD saved CPU)
         ...
t=meeting_end OR user taps "Summarize":
  K-Means clusters transcript segments
  Importance scoring trims low-value segments
  libllama.so summarizes cluster[0] → unload → cluster[1] → ... → merge
  Final minutes saved to /meetings/{id}/summary.md
```

### 3.3 Memory Budget by Platform

| Platform | Total RAM | OS Overhead | App Budget | Sequential Peak |
|---|---|---|---|---|
| iPhone 12 (4GB) | 4 GB | ~1.5 GB | ~2.5 GB | 1.2 GB ✅ |
| Samsung A54 (6GB) | 6 GB | ~2.0 GB | ~4.0 GB | 1.2 GB ✅ |
| Budget Android (3GB) | 3 GB | ~1.5 GB | ~1.5 GB | Use 0.5B model |
| MacBook (8GB) | 8 GB | ~3.0 GB | ~5.0 GB | 2.4 GB ✅ |
| Windows PC (16GB) | 16 GB | ~4.0 GB | ~12 GB | Full model ✅ |

### 3.4 Device Tier Detection (Runtime)

```rust
// Rust (Tauri) — executed at app startup
pub fn detect_device_tier() -> DeviceTier {
    let ram_gb = get_available_ram_gb();
    let cpu_cores = num_cpus::get();
    match (ram_gb, cpu_cores) {
        (r, _) if r >= 6.0 => DeviceTier::High,   // Whisper base + Qwen 1.5B
        (r, _) if r >= 3.0 => DeviceTier::Mid,    // Whisper tiny + Qwen 1.5B
        _                   => DeviceTier::Low,    // Whisper tiny + Qwen 0.5B
    }
}
```

---

## 4. Repository Structure

```
ama/                                    ← monorepo root
├── .github/
│   ├── workflows/
│   │   ├── ci-desktop.yml              ← Rust + Tauri build/test
│   │   ├── ci-mobile.yml               ← RN build/test (iOS + Android)
│   │   └── ci-core.yml                 ← C/C++ lib build + unit tests
│   └── CODEOWNERS
├── apps/
│   ├── desktop/                        ← Tauri application
│   │   ├── src-tauri/                  ← Rust backend
│   │   │   ├── Cargo.toml
│   │   │   ├── src/
│   │   │   │   ├── main.rs
│   │   │   │   ├── audio.rs            ← CPAL audio capture
│   │   │   │   ├── pipeline.rs         ← Orchestrates VAD→NS→STT→LLM
│   │   │   │   ├── ffi/
│   │   │   │   │   ├── whisper.rs      ← libwhisper.so FFI
│   │   │   │   │   ├── llama.rs        ← libllama.so FFI
│   │   │   │   │   ├── vad.rs          ← libvad.so FFI
│   │   │   │   │   └── rnnoise.rs      ← librnnoise.so FFI
│   │   │   │   ├── models.rs           ← Model download/management
│   │   │   │   └── storage.rs          ← Meeting data persistence
│   │   │   └── build.rs                ← Links C libs at compile time
│   │   └── src/                        ← React/TypeScript frontend
│   │       ├── components/
│   │       │   ├── RecordingControl.tsx
│   │       │   ├── TranscriptEditor.tsx ← Inline editable transcript
│   │       │   ├── SpeakerPanel.tsx     ← Speaker management
│   │       │   ├── SummaryViewer.tsx
│   │       │   └── ModelManager.tsx     ← Download/delete models
│   │       ├── hooks/
│   │       │   ├── usePipeline.ts
│   │       │   └── useTranscript.ts
│   │       └── store/
│   │           └── meetingStore.ts      ← Zustand state
│   └── mobile/                         ← React Native application
│       ├── android/
│       │   └── app/src/main/cpp/       ← JNI bridge
│       │       ├── CMakeLists.txt
│       │       └── ama_jni.cpp         ← JNI → C lib calls
│       ├── ios/
│       │   └── AmaCore/
│       │       ├── AmaCore.mm          ← Objective-C++ bridge
│       │       └── AmaCore.h
│       ├── src/
│       │   ├── NativeAmaCore.ts        ← TurboModule TypeScript spec
│       │   └── (same component tree as desktop where possible)
│       └── package.json
├── packages/
│   ├── core-ts/                        ← Shared TypeScript logic
│   │   ├── src/
│   │   │   ├── pipeline/
│   │   │   │   ├── keywords.ts         ← YAKE keyword extraction (TS port)
│   │   │   │   ├── clustering.ts       ← K-Means TF-IDF (TS port)
│   │   │   │   └── summarizer.ts       ← LLM prompt builder
│   │   │   ├── models/
│   │   │   │   ├── registry.ts         ← Model manifests + checksums
│   │   │   │   └── downloader.ts       ← Progressive download + verify
│   │   │   └── storage/
│   │   │       ├── transcript.ts        ← TranscriptSegment CRUD
│   │   │       └── meeting.ts           ← Meeting session management
│   │   └── package.json
│   └── ui-shared/                      ← Shared React components
│       └── package.json
├── native/                             ← C/C++ shared library source
│   ├── vad/
│   │   ├── vad.c                       ← Energy+ZCR VAD (custom)
│   │   ├── vad.h
│   │   └── CMakeLists.txt
│   ├── rnnoise/                        ← xiph/rnnoise submodule
│   │   └── (git submodule)
│   ├── whisper/                        ← ggerganov/whisper.cpp submodule
│   │   └── (git submodule)
│   ├── llama/                          ← ggerganov/llama.cpp submodule
│   │   └── (git submodule)
│   ├── speaker/                        ← Speaker embedding (ECAPA-TDNN tiny)
│   │   ├── ecapa_tiny.c
│   │   └── CMakeLists.txt
│   └── CMakeLists.txt                  ← Builds all libs for target platform
├── tools/
│   ├── model_downloader.py             ← CLI: download + verify GGUF models
│   ├── benchmark.py                    ← RTF + RAM benchmarks
│   ├── wer_test.py                     ← Word Error Rate evaluation
│   └── thai_codeswitching_eval.py      ← Thai+English accuracy test
├── tests/
│   ├── unit/
│   │   ├── test_vad.py                 ← VAD accuracy + RTF
│   │   ├── test_rnnoise.py             ← NS SNR improvement
│   │   ├── test_whisper_binding.py     ← CTX load + RTF
│   │   ├── test_llama_binding.py       ← Token generation + speed
│   │   └── test_summarizer.py          ← Clustering + LLM quality
│   ├── integration/
│   │   ├── test_full_pipeline.py       ← End-to-end 60s audio
│   │   └── test_memory_budget.py       ← Sequential load within limits
│   └── fixtures/
│       ├── thai_meeting_sample.wav     ← Real Thai speech @ 16kHz
│       ├── thai_english_mixed.wav      ← Code-switching sample
│       └── noisy_meeting.wav           ← Meeting room background noise
├── docs/
│   ├── BLUEPRINT.md                    ← This file
│   ├── ARCHITECTURE.md
│   └── API.md
├── scripts/
│   ├── build_native.sh                 ← Build all C libs for current platform
│   ├── build_native_android.sh         ← Cross-compile for Android ABIs
│   └── build_native_ios.sh             ← Build xcframework for iOS
├── Cargo.toml                          ← Workspace root (Rust)
├── package.json                        ← pnpm workspace root
└── pnpm-workspace.yaml
```

---

## 5. Phase 0 — Infrastructure & Toolchain

**Goal:** Every developer and CI machine can build the project from zero in ≤ 30 minutes.

### 5.1 Prerequisites

```bash
# All platforms
node >= 20.x          # LTS
pnpm >= 9.x           # monorepo package manager
rust >= 1.77          # stable toolchain
cmake >= 3.28
git >= 2.40

# Desktop (macOS additional)
xcode-select --install
brew install cmake llvm

# Desktop (Linux)
sudo apt install build-essential cmake libssl-dev \
  libwebkit2gtk-4.1-dev libayatana-appindicator3-dev

# Desktop (Windows)
# Install Visual Studio Build Tools 2022 + Windows SDK 10.0.26100+
# Install cmake via winget: winget install Kitware.CMake

# Mobile (iOS)
xcode >= 15.3
cocoapods >= 1.14

# Mobile (Android)
Android Studio >= 2024.1 (Hedgehog)
Android NDK r26d                        ← EXACT version, others may break
Android SDK API 26+ (Oreo)
```

### 5.2 Initial Setup Script

```bash
#!/usr/bin/env bash
# scripts/setup_dev.sh — Run once on fresh machine
set -euo pipefail

# 1. Submodules
git submodule update --init --recursive

# 2. Rust toolchain
rustup default stable
rustup target add \
  aarch64-apple-ios x86_64-apple-ios aarch64-apple-ios-sim \
  aarch64-linux-android armv7-linux-androideabi \
  x86_64-linux-android i686-linux-android

# 3. Node / pnpm
pnpm install

# 4. Build native C libs for current host
./scripts/build_native.sh

# 5. Download minimum test models
python tools/model_downloader.py \
  --stt tiny \
  --llm qwen2.5-0.5b-q4 \
  --verify-sha256

echo "✅ Dev environment ready"
```

### 5.3 CI Environment (GitHub Actions)

```yaml
# .github/workflows/ci-core.yml
name: Core C Libraries
on: [push, pull_request]
jobs:
  build-and-test:
    strategy:
      matrix:
        os: [ubuntu-24.04, macos-14, windows-2022]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
        with: { submodules: recursive }
      - name: Build native libs
        run: ./scripts/build_native.sh --test
      - name: Run unit tests
        run: python -m pytest tests/unit/ -v --tb=short
      - name: Run integration tests
        run: python -m pytest tests/integration/ -v --tb=short
        env:
          AMA_MODEL_DIR: ${{ runner.temp }}/models
```

### 5.4 Acceptance Criteria — Phase 0

```
[ ] git clone + git submodule update --init --recursive: succeeds
[ ] ./scripts/setup_dev.sh: completes in ≤ 30 min on clean Ubuntu 24.04
[ ] All C libraries build without warnings on Linux/macOS/Windows
[ ] python -m pytest tests/unit/: all pass (models not required — stub mode)
[ ] Tauri desktop app launches: cargo tauri dev
[ ] React Native Metro bundler starts: pnpm --filter mobile start
```

---

## 6. Phase 1 — Core C/C++ Libraries

**Goal:** All four C libs (`libvad`, `librnnoise`, `libwhisper`, `libllama`) built as shared libraries with verified exported symbols and passing unit tests.

### 6.1 libvad.so — Custom VAD

**Source:** `native/vad/vad.c` (custom, C99, no deps)  
**Algorithm:** Energy (RMS) + Zero-Crossing Rate hybrid with adaptive noise floor and hangover  
**Build:**

```cmake
# native/vad/CMakeLists.txt
add_library(vad SHARED vad.c)
target_compile_options(vad PRIVATE -O2 -march=native)
target_link_libraries(vad m)
set_target_properties(vad PROPERTIES
  OUTPUT_NAME "vad"
  PUBLIC_HEADER vad.h
)
```

**Exported API (must pass nm check):**
```
vad_create        → VadState*
vad_process       → int (0=silence, 1=speech)
vad_destroy       → void
vad_reset         → void
vad_speech_ratio  → float
vad_noise_floor   → float
```

**Acceptance Criteria:**
```
[ ] Builds to ≤ 20KB on all platforms
[ ] F1 Score ≥ 80% on tests/fixtures/thai_meeting_sample.wav
[ ] Recall = 100% (zero False Negatives — never miss speech)
[ ] RTF ≤ 0.001x (1000× faster than real-time)
[ ] Zero memory leaks (valgrind clean)
```

### 6.2 librnnoise.so — Neural Noise Suppression

**Source:** `native/rnnoise/` (git submodule: xiph/rnnoise)  
**Weights:** `native/rnnoise/src/rnnoise_data.c` — sourced from `noise-suppression-for-voice` repo's pre-generated file. See critical note below.

> **⚠️ CRITICAL BUILD NOTE FOR AGENTS:**  
> RNNoise requires pre-generated model weights (`rnnoise_data.c`).  
> The weights **cannot** be downloaded from `media.xiph.org` (restricted).  
> **Correct procedure:**  
> 1. `git clone --depth=1 https://github.com/werman/noise-suppression-for-voice.git /tmp/nsv`  
> 2. `cp /tmp/nsv/external/rnnoise/src/rnnoise_data_little.c native/rnnoise/src/rnnoise_data.c`  
> 3. `cp /tmp/nsv/external/rnnoise/include/rnnoise_data.h native/rnnoise/include/`  
> This is BSD-licensed and production-safe.

**Build:**
```bash
# scripts/build_rnnoise.sh
cd native/rnnoise
autoreconf -fi
./configure --disable-examples --disable-doc
# Compile manually to include rnnoise_data.c
gcc -O2 -march=native -shared -fPIC -DRNNOISE_BUILD \
    -I. -Iinclude -Isrc \
    -o ../../dist/librnnoise.so \
    src/denoise.c src/rnn.c src/nnet.c src/nnet_default.c \
    src/pitch.c src/celt_lpc.c src/kiss_fft.c src/rnnoise_tables.c \
    src/parse_lpcnet_weights.c src/rnnoise_data.c \
    src/x86/x86cpu.c src/x86/x86_dnn_map.c -lm
```

**Exported API (must pass nm check):**
```
rnnoise_create             → DenoiseState*
rnnoise_destroy            → void
rnnoise_process_frame      → float (VAD probability 0.0–1.0)
rnnoise_get_frame_size     → int (480)
rnnoise_model_from_filename → RNNModel*
rnnoise_model_free         → void
```

**Acceptance Criteria:**
```
[ ] Builds to ≤ 3MB (weights included)
[ ] rnnoise_get_frame_size() == 480
[ ] SNR improvement ≥ +3 dB on noisy speech (real audio fixture)
[ ] RTF ≤ 0.05x
[ ] No memory leaks
```

### 6.3 libwhisper.so — Speech-to-Text

**Source:** `native/whisper/` (git submodule: ggerganov/whisper.cpp)  
**Build:**

```bash
cd native/whisper
cmake -B build \
  -DBUILD_SHARED_LIBS=ON \
  -DWHISPER_BUILD_TESTS=OFF \
  -DWHISPER_BUILD_EXAMPLES=OFF \
  -DCMAKE_BUILD_TYPE=Release
cmake --build build -j$(nproc)
# Output: build/src/libwhisper.so + build/ggml/src/libggml*.so
```

**Required cmake flags by platform:**

| Platform | Additional Flags |
|---|---|
| macOS (Apple Silicon) | `-DGGML_METAL=ON` |
| iOS | `-DCMAKE_TOOLCHAIN_FILE=cmake/ios.toolchain.cmake -DPLATFORM=OS64` |
| Android | `-DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake -DANDROID_ABI=arm64-v8a` |
| Windows (DirectML) | `-DGGML_DIRECTML=ON` |
| Linux (Vulkan) | `-DGGML_VULKAN=ON` |

**C API used (must be present in libwhisper.so):**
```c
whisper_init_from_file(const char* path)               → whisper_context*
whisper_full_default_params(int strategy)               → whisper_full_params
whisper_full(ctx, params, samples, n_samples)           → int
whisper_full_n_segments(ctx)                            → int
whisper_full_get_segment_text(ctx, i)                   → const char*
whisper_full_get_segment_t0(ctx, i)                     → int64_t (centiseconds)
whisper_full_get_segment_t1(ctx, i)                     → int64_t
whisper_free(ctx)                                       → void
```

**Thai + Code-Switching Configuration:**
```c
// Always set these params for Thai/English mixed content
params.language = "th";
params.detect_language = false;         // prevent mid-session language switch
params.no_speech_thold = 0.6f;         // filter hallucinations
params.logprob_thold = -1.0f;
// initial_prompt passed as UTF-8 string:
params.initial_prompt = "การประชุม มีคำภาษาไทยและอังกฤษ เช่น deploy server API database cloud";
```

**Acceptance Criteria:**
```
[ ] libwhisper.so loads via ctypes/FFI without error
[ ] whisper-tiny RTF ≤ 0.5x on 1-core CPU (no GPU)
[ ] whisper-base RTF ≤ 1.0x on 1-core CPU (no GPU)
[ ] WER ≤ 15% on tests/fixtures/thai_meeting_sample.wav (whisper-base)
[ ] Code-switching: English tech terms preserved ≥ 80% (not transliterated)
[ ] Hallucination rate ≤ 5% (avg_logprob filter active)
```

### 6.4 libllama.so — Language Model

**Source:** `native/llama/` (git submodule: ggerganov/llama.cpp)  
**Build:**

```bash
cd native/llama
cmake -B build \
  -DBUILD_SHARED_LIBS=ON \
  -DLLAMA_BUILD_TESTS=OFF \
  -DLLAMA_BUILD_EXAMPLES=OFF \
  -DLLAMA_BUILD_SERVER=OFF \
  -DCMAKE_BUILD_TYPE=Release
cmake --build build -j$(nproc) --target llama
# Output: build/bin/libllama.so + build/bin/libggml*.so
```

**C API used:**
```c
llama_backend_init()
llama_model_default_params()                            → LlamaModelParams
llama_model_load_from_file(path, params)                → llama_model*
llama_context_default_params()                          → LlamaContextParams
llama_init_from_model(model, ctx_params)                → llama_context*
llama_model_get_vocab(model)                            → llama_vocab*
llama_tokenize(vocab, text, len, tokens, max, add_special, parse_special) → int32
llama_batch_get_one(tokens, n_tokens)                   → llama_batch
llama_decode(ctx, batch)                                → int32
llama_sampler_chain_init(params)                        → llama_sampler*
llama_sampler_init_greedy()                             → llama_sampler*
llama_sampler_chain_add(chain, sampler)
llama_sampler_sample(sampler, ctx, -1)                  → llama_token
llama_token_to_piece(vocab, token, buf, len, lstrip, special) → int32
llama_token_eos(vocab)                                  → llama_token
llama_kv_self_clear(ctx)
llama_free(ctx)
llama_model_free(model)
llama_backend_free()
```

**Summarization Prompt Template (ChatML format for Qwen):**
```
<|im_start|>system
คุณเป็นผู้ช่วยสรุปการประชุม สรุปเป็นภาษาไทย รักษาคำศัพท์เทคนิคภาษาอังกฤษไว้ตามเดิม
ตอบสั้นกระชับ ไม่เกิน 3-4 ประโยค<|im_end|>
<|im_start|>user
{cluster_text}
<|im_end|>
<|im_start|>assistant
```

**Acceptance Criteria:**
```
[ ] libllama.so loads via FFI without error
[ ] Qwen2.5-1.5B-Q4: ≥ 8 tok/sec on Apple M-series CPU
[ ] Qwen2.5-1.5B-Q4: ≥ 5 tok/sec on Intel i7 CPU (single thread)
[ ] Summary quality: contains ≥ 3 out of 5 key action items from fixture transcript
[ ] Thai output: ≥ 90% Thai characters (not garbled)
[ ] No memory leak after 10 sequential generate → free cycles
```

---

## 7. Phase 2 — Platform Bindings

**Goal:** TypeScript/JavaScript code can call all 4 C libs through the platform binding layer.

### 7.1 Desktop — Tauri Rust FFI

```rust
// src-tauri/src/ffi/whisper.rs
use std::ffi::{CStr, CString};

#[link(name = "whisper")]
extern "C" {
    fn whisper_init_from_file(path: *const i8) -> *mut WhisperContext;
    fn whisper_full_default_params(strategy: i32) -> WhisperFullParams;
    fn whisper_full(
        ctx: *mut WhisperContext,
        params: WhisperFullParams,
        samples: *const f32,
        n_samples: i32,
    ) -> i32;
    fn whisper_full_n_segments(ctx: *mut WhisperContext) -> i32;
    fn whisper_full_get_segment_text(ctx: *mut WhisperContext, i: i32) -> *const i8;
    fn whisper_full_get_segment_t0(ctx: *mut WhisperContext, i: i32) -> i64;
    fn whisper_full_get_segment_t1(ctx: *mut WhisperContext, i: i32) -> i64;
    fn whisper_free(ctx: *mut WhisperContext);
}

// Tauri command exposed to frontend
#[tauri::command]
pub async fn transcribe_chunk(audio: Vec<f32>) -> Result<Vec<Segment>, String> {
    // Call whisper FFI safely
    unsafe { /* ... */ }
}
```

**Rust build.rs (link C libs):**
```rust
// src-tauri/build.rs
fn main() {
    let lib_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap() + "/../../../dist";
    println!("cargo:rustc-link-search=native={lib_dir}");
    println!("cargo:rustc-link-lib=dylib=whisper");
    println!("cargo:rustc-link-lib=dylib=llama");
    println!("cargo:rustc-link-lib=dylib=vad");
    println!("cargo:rustc-link-lib=dylib=rnnoise");
    println!("cargo:rustc-link-lib=dylib=ggml");
    println!("cargo:rustc-link-lib=dylib=ggml-base");
    println!("cargo:rustc-link-lib=dylib=ggml-cpu");
}
```

### 7.2 Mobile — React Native JSI + TurboModule

**TypeScript Spec:**
```typescript
// packages/mobile/src/NativeAmaCore.ts
import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  // Audio pipeline
  startRecording(config: RecordingConfig): Promise<void>;
  stopRecording(): Promise<string>;  // returns session_id

  // STT
  transcribeChunk(sessionId: string, chunkIndex: number): Promise<TranscriptChunk>;

  // LLM
  summarizeMeeting(sessionId: string, segments: string[]): Promise<string>;

  // Model management
  isModelLoaded(modelId: string): boolean;
  loadModel(modelId: string): Promise<void>;
  unloadModel(modelId: string): void;

  // System
  getDeviceTier(): 'high' | 'mid' | 'low';
  getAvailableRamMb(): number;
}

export default TurboModuleRegistry.getEnforcing<Spec>('AmaCore');
```

**Android JNI Bridge:**
```cpp
// mobile/android/app/src/main/cpp/ama_jni.cpp
#include <jni.h>
#include "whisper.h"
#include "llama.h"
#include "vad.h"
#include "rnnoise.h"

extern "C" JNIEXPORT jstring JNICALL
Java_com_ama_AmaModule_transcribeChunk(
    JNIEnv *env, jobject, jfloatArray audio_samples, jint n_samples
) {
    float *samples = env->GetFloatArrayElements(audio_samples, nullptr);
    // Call whisper C API...
    env->ReleaseFloatArrayElements(audio_samples, samples, JNI_ABORT);
    return env->NewStringUTF(result_text);
}
```

**iOS Objective-C++ Bridge:**
```objc
// mobile/ios/AmaCore/AmaCore.mm
#import "AmaCore.h"
#include "whisper.h"

@implementation AmaCore

RCT_EXPORT_MODULE()

RCT_EXPORT_METHOD(transcribeChunk:(NSArray<NSNumber*>*)samples
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    // Convert NSArray → float[] → call whisper C API
}
@end
```

**Acceptance Criteria — Phase 2:**
```
[ ] Desktop: tauri::invoke('transcribe_chunk') returns segments from C lib
[ ] Desktop: tauri::invoke('generate_summary') returns text from C lib
[ ] Mobile iOS: TurboModule spec verified by `react-native codegen`
[ ] Mobile iOS: JNI/ObjC++ bridge calls C lib without crash on iPhone 12
[ ] Mobile Android: JNI bridge calls C lib on arm64-v8a (Samsung S21 or equivalent)
[ ] Memory: no Rust/Swift/Kotlin memory leak after 100 call cycles (Instruments / Heaptrack)
```

---

## 8. Phase 3 — Audio Pipeline

**Goal:** Continuous audio capture → VAD → RNNoise → 30s chunk buffer → Whisper transcript.

### 8.1 Desktop Audio (CPAL + Rust)

```rust
// src-tauri/src/audio.rs
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};

pub struct AudioCapture {
    stream: cpal::Stream,
    chunk_tx: std::sync::mpsc::Sender<Vec<f32>>,
}

impl AudioCapture {
    pub fn start(config: AudioConfig) -> Result<Self, Error> {
        let host   = cpal::default_host();
        let device = host.default_input_device().ok_or(Error::NoMic)?;

        // Force 16kHz mono f32 (required by Whisper and VAD)
        let stream_config = cpal::StreamConfig {
            channels: 1,
            sample_rate: cpal::SampleRate(16000),
            buffer_size: cpal::BufferSize::Fixed(480), // 30ms frames
        };
        // ...
    }
}
```

### 8.2 Pipeline State Machine

```
States: IDLE → RECORDING → PROCESSING_CHUNK → SUMMARIZING → IDLE

IDLE:
  On "Start Recording" → transition to RECORDING

RECORDING (runs continuously):
  Every 30ms frame:
    1. Read 480 samples from CPAL
    2. libvad.so: process(frame) → is_speech
    3. librnnoise.so: process(frame, is_speech) → clean_frame
    4. Append clean_frame to current_chunk
    5. IF len(current_chunk) >= 480000 (30s) → transition to PROCESSING_CHUNK

PROCESSING_CHUNK:
  1. Compute speech_ratio from VAD decisions in chunk
  2. IF speech_ratio < 0.05: discard chunk → back to RECORDING
  3. ELSE: libwhisper.so: transcribe(chunk) → segments
  4. For each segment: assign speaker_id via embedding cosine similarity
  5. Display segments in UI (user can edit inline)
  6. Clear chunk buffer → back to RECORDING

SUMMARIZING (triggered by user or meeting end):
  1. Unload Whisper from RAM
  2. YAKE keyword extraction on all segments
  3. K-Means cluster segments (k = min(4, n_segments))
  4. Score segment importance
  5. For each cluster: libllama.so: generate(prompt) → cluster_summary
  6. libllama.so: generate(merge_prompt) → final_summary
  7. Save to /meetings/{id}/summary.md
  8. Unload LLM from RAM → back to IDLE
```

### 8.3 Background Processing (Mobile)

**iOS Constraints:**
```swift
// Must configure AVAudioSession for background audio
try AVAudioSession.sharedInstance().setCategory(
    .record,
    mode: .measurement,
    options: [.allowBluetooth, .mixWithOthers]
)
try AVAudioSession.sharedInstance().setActive(true)
// Register for background task to process chunks
BGTaskScheduler.shared.register(
    forTaskWithIdentifier: "com.ama.process-chunk",
    using: nil
) { task in
    self.processNextChunk(task: task as! BGProcessingTask)
}
```

**Android Constraints:**
```kotlin
// Foreground Service required for background audio capture
class AmaRecordingService : Service() {
    override fun onCreate() {
        val notification = buildNotification()  // Required: visible notification
        startForeground(NOTIFICATION_ID, notification)
        startAudioCapture()
    }
}
```

**Acceptance Criteria — Phase 3:**
```
[ ] 60s synthetic audio processed without crash on all platforms
[ ] VAD correctly gates: silence chunks not sent to Whisper
[ ] RNNoise reduces background noise (perceptual quality improvement)
[ ] Whisper transcribes Thai+English without forced transliteration
[ ] Transcript appears in UI within 3s of chunk completion
[ ] Mobile: app continues recording when screen is off (background mode active)
[ ] Memory: no leak after 10 × 30s chunk cycles
[ ] RTF (full pipeline, CPU only): ≤ 0.5x for whisper-tiny
```

---

## 9. Phase 4 — ML/LLM Pipeline

**Goal:** Transcript segments → keyword extraction → clustering → LLM summarization → meeting minutes.

### 9.1 YAKE Keyword Extraction (TypeScript/Rust)

Implement in both TypeScript (`packages/core-ts/src/pipeline/keywords.ts`) and as a Rust module for Tauri. Algorithm:

```typescript
// Simplified YAKE — no external deps
function extractKeywords(text: string, topN: number = 15): [string, number][] {
  const words = tokenize(text);            // split + lowercase + remove punctuation
  const filtered = words.filter(w => !STOPWORDS_TH.has(w) && !STOPWORDS_EN.has(w));
  const tf = countFrequency(filtered);
  const scores = new Map<string, number>();

  for (const [word, freq] of tf) {
    const relFreq = freq / filtered.length;
    const firstPos = filtered.indexOf(word) / filtered.length;
    const posWeight = 1.0 / (1.0 + firstPos);
    scores.set(word, (1 - relFreq) / posWeight);  // lower = more important
  }

  return [...scores.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, topN);
}
```

### 9.2 K-Means Clustering (TypeScript/Rust)

```typescript
// TF-IDF vectorization + K-Means
function clusterSegments(segments: string[], k: number): number[] {
  const vectors = tfidfVectorize(segments);
  return kMeans(vectors, k, { maxIter: 20, seed: 42 });
}
```

### 9.3 Importance Scoring

```typescript
function scoreImportance(segment: string, keywords: Set<string>): number {
  const words = new Set(tokenize(segment));
  const kwHit     = intersect(words, keywords).size / keywords.size;
  const actionHit = intersect(words, ACTION_WORDS).size / 10;
  const length    = Math.min(segment.length / 200, 1.0);
  return Math.min(1.0, kwHit * 0.5 + actionHit * 0.3 + length * 0.2);
}

const ACTION_WORDS = new Set([
  'ตกลง','จะทำ','ต้องทำ','มอบหมาย','กำหนด','deadline',
  'action','todo','must','assign','commit','plan'
]);
```

### 9.4 LLM Orchestration

```typescript
// Sequential: one cluster at a time to control RAM
async function summarizeMeeting(segments: TranscriptSegment[]): Promise<string> {
  const keywords  = extractKeywords(segments.map(s => s.text).join(' '));
  const clusters  = clusterSegments(segments.map(s => s.text), 4);
  const important = filterByImportance(segments, clusters, keywords);

  const clusterSummaries: string[] = [];
  for (const [ki, clusterSegs] of groupByCluster(important)) {
    const prompt = buildClusterPrompt(clusterSegs, ki, keywords);
    const summary = await NativeAmaCore.generateSummary(prompt, { maxTokens: 200 });
    clusterSummaries.push(summary);
  }

  const finalPrompt = buildMergePrompt(clusterSummaries);
  return NativeAmaCore.generateSummary(finalPrompt, { maxTokens: 400 });
}
```

**Acceptance Criteria — Phase 4:**
```
[ ] YAKE: extracts ≥ 5 meaningful keywords from 14-segment Thai meeting transcript
[ ] YAKE: RTF < 5ms for 60s transcript
[ ] Clustering: 14 segments → 4 non-empty clusters in ≤ 10ms
[ ] Importance scoring: action items score ≥ 0.5 (verified manually)
[ ] LLM: Qwen2.5-1.5B summary contains ≥ 3/5 key action items from fixture
[ ] LLM: Output is ≥ 90% Thai characters
[ ] LLM: English tech terms preserved (deploy, server, API not transliterated)
[ ] End-to-end 60s meeting → final summary in ≤ 90s on Intel i7 (CPU-only)
```

---

## 10. Phase 5 — UI/UX Layer

**Goal:** Production-quality UI with transcript editor, speaker management, and model manager.

### 10.1 Transcript Editor Component

```typescript
interface TranscriptSegment {
  id:          string;
  text:        string;
  speaker_id:  string;
  start_ms:    number;
  end_ms:      number;
  source:      'stt' | 'user_edited';   // user_edited = STT cannot overwrite
  confidence:  number;                   // < 0.7 → show yellow underline
  locked:      boolean;                  // true = user is currently editing
}
```

**UX Requirements:**
- Segments display in real-time as they arrive from STT
- Low-confidence words (< 0.7) shown with yellow underline
- Click any word to edit inline — segment locks during edit
- Speaker name shows as colored badge; click to rename
- "Undo" reverts to STT original

### 10.2 Speaker Management

```typescript
interface Speaker {
  id:         string;           // UUID
  name:       string;           // "Speaker 1" default → user renames
  color:      string;           // assigned from palette
  embedding:  Float32Array;     // 256-dim ECAPA-TDNN embedding
  sample_count: number;         // number of frames used to build embedding
}

// Auto-assign speaker by cosine similarity
function assignSpeaker(frameEmbedding: Float32Array, speakers: Speaker[]): string {
  const sims = speakers.map(s => cosineSimilarity(frameEmbedding, s.embedding));
  const maxSim = Math.max(...sims);
  if (maxSim > 0.85) return speakers[sims.indexOf(maxSim)].id;
  if (maxSim < 0.65) return createNewSpeaker();
  return 'unknown';  // show "?" badge — user must confirm
}
```

### 10.3 Model Manager UI

**Requirements:**
- Show all available models with: name, size, RAM required, quality rating
- RAM indicator: color bar showing model RAM vs device available RAM
- Download button with progress (chunked download, resume on failure)
- SHA-256 verification after download
- Delete button (with confirmation if model is recommended for current device)
- "Auto-select best model for this device" toggle (on by default)

**Model Registry Format:**
```typescript
interface ModelManifest {
  id:           string;
  name:         string;
  type:         'stt' | 'llm';
  size_mb:      number;
  ram_mb:       number;          // peak RAM during inference
  sha256:       string;
  download_url: string;
  min_ram_mb:   number;          // device RAM required to use this model
  quality:      1 | 2 | 3;      // 1=fast, 2=balanced, 3=best
  languages:    string[];        // ['th', 'en']
}
```

**Acceptance Criteria — Phase 5:**
```
[ ] Transcript appears within 3s of STT completing (no render blocking)
[ ] Inline edit: user edits do not get overwritten by subsequent STT output
[ ] Low-confidence underline: visible on words with confidence < 0.7
[ ] Speaker assignment: correct ≥ 80% for 2-person meeting (real audio fixture)
[ ] Speaker rename: persists across app restart (stored in meeting JSON)
[ ] Model manager: shows correct RAM requirement for each model
[ ] Model download: resumes after network interruption
[ ] SHA-256 verification: corrupt download detected and re-downloaded
[ ] Model delete: frees disk space correctly (verified via stat())
```

---

## 11. Phase 6 — Hardware Acceleration

**Goal:** GPU/NPU used when available; CPU fallback always works.

### 11.1 Platform Acceleration Matrix

| Platform | Primary | Secondary | Fallback |
|---|---|---|---|
| macOS (M-series) | Metal (ggml-metal) | — | CPU |
| macOS (Intel) | CPU AVX2 | — | CPU |
| iOS | Metal | — | CPU |
| Android (ARM) | Vulkan | NNAPI | CPU |
| Android (Qualcomm) | Vulkan | QNN | NNAPI → CPU |
| Windows | DirectML | Vulkan | CPU |
| Linux | Vulkan | OpenCL | CPU |

### 11.2 Detection & Configuration

```rust
// src-tauri/src/hardware.rs
pub fn configure_acceleration(params: &mut LlamaModelParams) {
    #[cfg(target_os = "macos")]
    {
        // Metal is enabled at cmake build time (-DGGML_METAL=ON)
        // No runtime config needed — ggml auto-detects
        params.n_gpu_layers = 99; // offload all layers to Metal
    }

    #[cfg(target_os = "android")]
    {
        if vulkan_available() {
            params.n_gpu_layers = 20;  // partial offload — safe default
        } else if nnapi_available() {
            // NNAPI via llama.cpp's -DGGML_KOMPUTE=ON
            params.n_gpu_layers = 10;
        }
        // else: CPU only, n_gpu_layers = 0
    }

    #[cfg(target_os = "windows")]
    {
        if directml_available() {
            params.n_gpu_layers = 99;
        }
    }
}

fn vulkan_available() -> bool {
    // Check for Vulkan instance creation success
    unsafe { check_vulkan_support() }
}
```

### 11.3 Thermal Management

```rust
// Monitor device temperature and adapt chunk size
pub struct ThermalMonitor {
    throttle_threshold: f32,  // 0.7 = 70% thermal capacity
}

impl ThermalMonitor {
    pub fn get_chunk_duration_s(&self) -> f32 {
        let thermal_state = self.get_thermal_state();
        match thermal_state {
            ThermalState::Nominal  => 30.0,
            ThermalState::Fair     => 45.0,  // slow down
            ThermalState::Serious  => 60.0,
            ThermalState::Critical => {
                // Force CPU-only, reduce model size
                self.trigger_fallback_mode();
                60.0
            }
        }
    }
}
```

**Acceptance Criteria — Phase 6:**
```
[ ] macOS Metal: Whisper base RTF ≤ 0.15x (vs 0.5x CPU)
[ ] iOS Metal: Whisper tiny RTF ≤ 0.2x on iPhone 12
[ ] Android Vulkan: Whisper tiny RTF ≤ 0.4x on Snapdragon 8 Gen 1
[ ] CPU fallback: works correctly when GPU unavailable (verified by disabling GPU in test)
[ ] Thermal: chunk interval increases when thermal state is Serious/Critical
[ ] Battery: ≤ 15% drain per hour on iPhone (measured via Instruments)
[ ] Battery: ≤ 20% drain per hour on Android (measured via Battery Historian)
```

---

## 12. Phase 7 — Testing & Validation Gates

**Goal:** Every Phase has quantified pass/fail gates. CI blocks merges on gate failure.

### 12.1 Test Audio Fixtures (Required)

Agents must create or procure these before running acceptance tests:

| File | Content | Format | Duration |
|---|---|---|---|
| `thai_meeting_sample.wav` | Native Thai speech, single speaker, quiet room | 16kHz mono WAV | 60s |
| `thai_english_mixed.wav` | Thai+English code-switching (IT meeting) | 16kHz mono WAV | 60s |
| `noisy_meeting.wav` | Thai speech + office background noise (~8dB SNR) | 16kHz mono WAV | 60s |
| `two_speaker.wav` | Two distinct speakers alternating in Thai | 16kHz mono WAV | 120s |
| `silence.wav` | Pure silence | 16kHz mono WAV | 30s |

> **Agent Note:** If real audio is unavailable, use `tools/generate_test_fixtures.py` to create synthetic versions. Synthetic fixtures have lower acceptance thresholds (marked below).

### 12.2 Unit Tests

```python
# tests/unit/test_vad.py
def test_vad_recall_zero_fn():
    """VAD must never miss speech (FN = 0)."""
    audio, gt = load_fixture('thai_meeting_sample.wav')
    vad = VadBinding()
    results = [vad.process(frame) for frame in chunk_frames(audio)]
    fn = sum(1 for r, g in zip(results, gt) if not r.is_speech and g)
    assert fn == 0, f"VAD missed {fn} speech frames"

def test_vad_f1():
    audio, gt = load_fixture('thai_meeting_sample.wav')
    # ... compute F1
    assert f1 >= 0.80

def test_vad_rtf():
    audio = np.random.randn(16000 * 60).astype(np.float32)
    t0 = time.perf_counter()
    for frame in chunk_frames(audio, 480):
        vad.process(frame)
    rtf = (time.perf_counter() - t0) / 60.0
    assert rtf <= 0.001

def test_rnnoise_snr():
    clean  = load_fixture('thai_meeting_sample.wav')
    noisy  = add_noise(clean, snr_db=10)
    denoised = run_rnnoise(noisy)
    snr_before = compute_snr(clean, noisy)
    snr_after  = compute_snr(clean, denoised)
    assert snr_after > snr_before, "RNNoise made things worse"

def test_whisper_wer():
    audio = load_fixture('thai_meeting_sample.wav')
    reference = load_reference_transcript('thai_meeting_sample.txt')
    hypothesis = whisper_transcribe(audio, model='base', language='th')
    wer = compute_wer(reference, hypothesis)
    assert wer <= 0.15, f"WER {wer:.2%} exceeds threshold"

def test_whisper_codeswitching():
    audio = load_fixture('thai_english_mixed.wav')
    text = whisper_transcribe(audio, language='th')
    en_terms = ['deploy', 'server', 'API', 'database']
    preserved = sum(1 for t in en_terms if t.lower() in text.lower())
    assert preserved >= 0.8 * len(en_terms), "English terms were transliterated"
```

### 12.3 Integration Tests

```python
# tests/integration/test_full_pipeline.py
def test_memory_sequential_load():
    """Whisper + LLM sequential load stays within 2GB on 4GB device."""
    peak_ram = measure_peak_ram(run_full_pipeline, audio_60s)
    assert peak_ram <= 2048, f"Peak RAM {peak_ram}MB exceeds budget"

def test_end_to_end_rtf():
    """Full pipeline (VAD+NS+STT) RTF ≤ 0.5x on CPU."""
    t0 = time.perf_counter()
    run_full_pipeline(audio_60s)
    rtf = (time.perf_counter() - t0) / 60.0
    assert rtf <= 0.5

def test_summary_quality():
    """LLM summary contains key action items."""
    transcript = load_fixture_transcript('thai_meeting_sample.txt')
    summary = run_summarizer(transcript)
    action_items = load_expected_actions('thai_meeting_sample_actions.txt')
    found = sum(1 for item in action_items if item in summary)
    assert found >= 0.6 * len(action_items), f"Only {found}/{len(action_items)} actions found"
```

### 12.4 Phase Gate Summary

```
GATE-0 (Infrastructure):
  PASS: All tools installed, all libs build, tests run in stub mode

GATE-1 (C Libraries):
  PASS: All 4 libs build + export symbols + unit tests green + RTF targets met

GATE-2 (Bindings):
  PASS: FFI/JSI calls succeed on all platforms + no memory leaks

GATE-3 (Audio Pipeline):
  PASS: 60s audio → transcript in ≤ 30s (CPU only) + WER ≤ 15%

GATE-4 (ML/LLM Pipeline):
  PASS: Summary quality ≥ 60% action items + Thai output ≥ 90%

GATE-5 (UI/UX):
  PASS: Transcript editor: all 5 UX requirements verified by manual QA

GATE-6 (Hardware Acceleration):
  PASS: Metal/Vulkan RTF improvements verified on target hardware

GATE-7 (Full System):
  PASS: All integration tests green + thermal test (60min continuous)
```

---

## 13. Phase 8 — Release & Distribution

### 13.1 Desktop Distribution

```
macOS:
  - Sign with Apple Developer certificate
  - Notarize via xcrun notarytool
  - Distribute as .dmg (via Tauri's built-in bundler)
  - App Store: optional (may need entitlements review)

Windows:
  - Sign with EV certificate (required for SmartScreen)
  - Distribute as .msi or .exe installer
  - Microsoft Store: optional

Linux:
  - Distribute as .AppImage (portable)
  - Also: .deb for Ubuntu, .rpm for Fedora
  - Snap/Flatpak: optional
```

### 13.2 Mobile Distribution

```
iOS:
  - TestFlight for beta
  - App Store: requires privacy manifest (NSSpeechRecognitionUsageDescription etc.)
  - All microphone usage is local — must declare in privacy manifest

Android:
  - Google Play Internal Testing → Closed → Open → Production
  - Declare RECORD_AUDIO permission in manifest
  - Target API 34+ (Android 14)
```

### 13.3 Model Hosting

```
Models are NOT bundled in the app (too large).
Distribution:
  1. On first launch: Model Manager UI prompts user to download
  2. Default: whisper-tiny + qwen2.5-1.5b-q4 (auto-selected by device tier)
  3. Host models on: GitHub Releases or Cloudflare R2 (not HuggingFace — may be blocked)
  4. Fallback: user can sideload GGUF files from Files app / file picker

Model Update Strategy:
  - Models are versioned in ModelRegistry (packages/core-ts/src/models/registry.ts)
  - App update is NOT required to add new models (registry fetched from CDN)
  - SHA-256 required in registry for every model file
```

### 13.4 Versioning

```
Semantic Versioning: MAJOR.MINOR.PATCH
  MAJOR: Breaking change to storage format, C API, or platform minimum
  MINOR: New model support, new language support, new UI feature
  PATCH: Bug fix, performance improvement

Release cadence:
  - Patch: as needed
  - Minor: monthly
  - Major: when architecture changes require
```

---

## 14. Agent Execution Rules

These rules govern how an AI Agent must behave when executing tasks from this blueprint.

### 14.1 General Rules

```
RULE-A1: READ THIS DOCUMENT FIRST
  Before writing any code, read Sections 2 (Constraints), 3 (Architecture),
  and the relevant Phase section. Do not guess intent from context alone.

RULE-A2: ONE PHASE AT A TIME
  Complete all Acceptance Criteria for Phase N before beginning Phase N+1.
  Do not start Phase 2 if any Phase 1 Acceptance Criterion is marked [ ].

RULE-A3: NEVER MODIFY LOCKED TECH STACK
  Do not substitute Tauri for Electron, or React Native for Flutter, or
  whisper.cpp for a cloud API. Raise an issue if constraints are blocking.

RULE-A4: STUB MODE FIRST
  When implementing a binding, implement stub mode (return hardcoded data)
  before implementing real mode. Stubs let other Agents work in parallel.

RULE-A5: WRITE TESTS BEFORE CODE (TDD)
  For every function, write the test first. This is required, not optional.

RULE-A6: VERIFY SHA-256 ON ALL DOWNLOADS
  When downloading any binary (model, library, tool), verify SHA-256 before use.
  If verification fails: delete file, log error, do not proceed.

RULE-A7: LOG REASONING, NOT JUST RESULTS
  When a test fails, log: (a) what was expected, (b) what was received,
  (c) hypothesis for root cause, (d) fix applied. Do not just fix silently.

RULE-A8: MEMORY LEAK IS A BLOCKER
  If valgrind or Instruments or LSAN reports a memory leak in C code,
  it is a P0 blocker. Do not mark any Phase as complete with known leaks.

RULE-A9: NEVER SKIP ACCEPTANCE CRITERIA
  The Acceptance Criteria in each Phase are binary (pass/fail).
  Partial passes are not accepted. If blocked, escalate.

RULE-A10: CONSTRAINT VIOLATIONS = TASK ABORT
  If any CONSTRAINT-01 through CONSTRAINT-08 would be violated by completing
  a task, ABORT the task immediately and report the conflict.
```

### 14.2 C Library Rules

```
RULE-C1: BUILD FOR HOST FIRST
  Always confirm the lib builds and passes tests on the development host
  before cross-compiling for other platforms.

RULE-C2: SHARED LIBS ONLY
  Never statically link C libs into the Rust/Kotlin/Swift binary.
  Always build as .so / .dylib / .dll for hot-swap and size.

RULE-C3: SYMBOL VERIFICATION
  After every build, run: nm -D libXXX.so | grep "T " | sort
  Confirm every exported function is present.

RULE-C4: RNNOISE WEIGHTS SOURCE
  ONLY use rnnoise_data.c from werman/noise-suppression-for-voice repo.
  Do NOT attempt to download from media.xiph.org (blocked in many environments).
  Do NOT use randomly found rnnoise_data.c files from unknown sources.

RULE-C5: WHISPER LANGUAGE CONFIG
  For Thai/English content, ALWAYS set:
    params.language = "th"
    params.detect_language = false
    params.initial_prompt = [Thai+English context string]
  Never use auto language detection for mixed content.
```

### 14.3 Mobile-Specific Rules

```
RULE-M1: SEQUENTIAL MODEL LOADING
  On mobile, NEVER load libwhisper and libllama simultaneously.
  Always: transcribe → dlclose(whisper) → dlopen(llama) → summarize → dlclose(llama)

RULE-M2: CHECK RAM BEFORE LOADING
  Before dlopen() any model lib:
    available = getAvailableRamMb()
    required  = MODEL_RAM_REQUIREMENTS[model_id]
    if available < required * 1.2: use fallback model

RULE-M3: ANDROID ABI
  Build for: arm64-v8a (primary), armeabi-v7a (legacy fallback)
  Do NOT build x86 for production (only for emulator testing)

RULE-M4: IOS BACKGROUND AUDIO
  AudioSession category MUST be .record with appropriate options.
  Test: lock screen during recording → audio must continue.

RULE-M5: THERMAL THROTTLE DETECTION
  iOS: monitor ProcessInfo.processInfo.thermalState
  Android: monitor Intent.ACTION_BATTERY_CHANGED + temperature field
  When Serious: increase chunk_interval to 60s, log warning.
```

---

## 15. Decision Trees

### 15.1 Model Selection Decision Tree

```
START: User opens app for first time
  │
  ├─ detect_device_tier()
  │   ├─ available_ram >= 6 GB → Tier HIGH
  │   │     STT: whisper-base  | LLM: Qwen2.5-1.5B-Q4
  │   ├─ available_ram >= 3 GB → Tier MID
  │   │     STT: whisper-tiny  | LLM: Qwen2.5-1.5B-Q4
  │   └─ available_ram < 3 GB  → Tier LOW
  │         STT: whisper-tiny  | LLM: Qwen2.5-0.5B-Q4
  │
  ├─ models_downloaded?
  │   ├─ YES → show Model Manager (confirm selection)
  │   └─ NO  → show Download Prompt
  │             user confirms → download_model(stt) + download_model(llm)
  │             verify_sha256() → fail → re-download
  │             success → save to /models/ → proceed
  │
  └─ END: models ready, recording can begin
```

### 15.2 Transcription Decision Tree

```
START: 30s audio chunk ready
  │
  ├─ speech_ratio < 0.05?
  │   └─ YES → DISCARD chunk, log "silent chunk skipped"
  │
  ├─ check_available_ram() < whisper_model_ram * 1.2?
  │   └─ YES → switch to smaller model (tiny), retry
  │
  ├─ whisper_transcribe(chunk)
  │   ├─ returns segments → continue
  │   ├─ avg_logprob < -1.0 → DISCARD (hallucination detected), log
  │   └─ error → log error, skip chunk, continue recording
  │
  ├─ no_speech_prob > 0.9?
  │   └─ YES → DISCARD segment
  │
  └─ append segments to transcript, display in UI
```

### 15.3 Summarization Decision Tree

```
START: User taps "Summarize" or meeting ends
  │
  ├─ segment_count < 3?
  │   └─ YES → return "ไม่มีเนื้อหาการประชุมที่ตรวจพบ" (insufficient content)
  │
  ├─ unload_whisper_model()   ← free RAM for LLM
  │
  ├─ keywords = yake_extract(all_segments)
  ├─ clusters = kmeans(segments, k=min(4, segment_count))
  ├─ important = filter_by_importance(clusters, keywords, threshold=0.1)
  │
  ├─ FOR each cluster:
  │   ├─ check_available_ram() < llm_model_ram * 1.2?
  │   │   └─ YES → switch to Qwen2.5-0.5B fallback
  │   ├─ llama_generate(cluster_prompt) → cluster_summary
  │   └─ append to cluster_summaries
  │
  ├─ llama_generate(merge_prompt, cluster_summaries) → final_summary
  ├─ unload_llm_model()       ← free RAM
  ├─ save to /meetings/{id}/summary.md
  │
  └─ display summary in UI
```

### 15.4 Hardware Acceleration Decision Tree

```
START: App launches, configure inference backends
  │
  ├─ platform == macOS or iOS?
  │   └─ Metal supported? (always YES on M-series, iPhone A12+)
  │       ├─ YES → n_gpu_layers = 99 (full Metal offload)
  │       └─ NO  → n_gpu_layers = 0  (CPU fallback)
  │
  ├─ platform == Android?
  │   ├─ Vulkan available?
  │   │   ├─ YES → n_gpu_layers = 20 (partial offload, conservative)
  │   │   └─ NO → NNAPI available?
  │   │           ├─ YES → n_gpu_layers = 10
  │   │           └─ NO  → n_gpu_layers = 0 (CPU)
  │   └─ MediaTek chip?
  │       └─ YES → force CPU (MediaTek Vulkan drivers have known bugs pre-2024)
  │
  ├─ platform == Windows?
  │   ├─ DirectML available? (requires DXGI adapter)
  │   │   ├─ YES → n_gpu_layers = 99
  │   │   └─ NO → Vulkan available?
  │   │           ├─ YES → n_gpu_layers = 99
  │   │           └─ NO  → n_gpu_layers = 0
  │   └─ END
  │
  └─ platform == Linux?
      ├─ Vulkan available?
      │   ├─ YES → n_gpu_layers = 99
      │   └─ NO  → n_gpu_layers = 0
      └─ END
```

---

## 16. Acceptance Criteria Summary

Quick reference: all Acceptance Criteria across all phases.

### Performance Targets

| Metric | Target | Platform |
|---|---|---|
| VAD RTF | ≤ 0.001× | All |
| VAD F1 Score | ≥ 80% | All |
| VAD False Negatives | = 0 | All |
| RNNoise RTF | ≤ 0.05× | All |
| RNNoise SNR improvement | ≥ +3 dB | All (real audio) |
| Whisper tiny RTF (CPU) | ≤ 0.5× | All |
| Whisper base RTF (CPU) | ≤ 1.0× | All |
| Whisper WER (Thai) | ≤ 15% | All |
| LLM tok/sec (1.5B Q4) | ≥ 5 tok/s | CPU-only |
| Full pipeline RTF | ≤ 0.5× | CPU-only |
| End-to-end 60s → summary | ≤ 90s | Intel i7 CPU |
| Peak RAM (sequential) | ≤ 2 GB | 4GB device |
| Battery drain | ≤ 20%/hr | Mobile |

### Quality Targets

| Metric | Target |
|---|---|
| Thai WER | ≤ 15% |
| English terms preserved (code-switching) | ≥ 80% |
| Summary action item coverage | ≥ 60% |
| Thai output ratio in summaries | ≥ 90% |
| Speaker assignment accuracy | ≥ 80% |
| Hallucination rate (Whisper) | ≤ 5% |

### Reliability Targets

| Metric | Target |
|---|---|
| Memory leaks | Zero |
| OOM crashes | Zero on Tier MID devices |
| Background recording continuity | 100% (1hr session) |
| SHA-256 verification | 100% on model downloads |
| GPU → CPU fallback success | 100% |
| App crash rate (production) | < 0.1% sessions |

---

*End of Production Blueprint v1.0*  
*Generated from PoC validation: Memory Budget PoC + Audio Pipeline PoC + LLM Pipeline PoC + RNNoise Binding PoC*  
*All performance targets validated in sandbox environment — verify on target hardware before release.*