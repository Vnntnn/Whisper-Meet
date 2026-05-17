# CLAUDE.md — tests/
# Testing standards and fixture requirements

## Test Philosophy

Every test is a **binary gate** — PASS or FAIL, no partial credit.
Tests define what "working" means. If a test passes, the feature works.
If a test is deleted to make CI green, that is a regression, not a fix.

## Test Structure

```
tests/
├── unit/               ← Fast, no models required (stub mode OK), < 30s total
│   ├── test_vad.py
│   ├── test_rnnoise.py
│   ├── test_whisper_binding.py
│   ├── test_llama_binding.py
│   └── test_summarizer.py
├── integration/        ← Requires model files, may take minutes
│   ├── test_full_pipeline.py
│   └── test_memory_budget.py
└── fixtures/           ← Audio files + reference transcripts
    ├── thai_meeting_sample.wav      ← 16kHz mono, 60s, native Thai speech
    ├── thai_english_mixed.wav       ← 16kHz mono, 60s, code-switching
    ├── noisy_meeting.wav            ← 16kHz mono, 60s, ~8dB SNR
    ├── two_speaker.wav              ← 16kHz mono, 120s, 2 distinct speakers
    ├── silence.wav                  ← 16kHz mono, 30s, pure silence
    ├── thai_meeting_sample.txt      ← Reference transcript (UTF-8)
    ├── thai_meeting_actions.txt     ← Expected action items (one per line)
    └── thai_english_mixed.txt       ← Reference transcript with EN terms marked
```

## Fixture Requirements (Critical)

```python
# All .wav files must be:
import soundfile as sf
audio, sr = sf.read('fixtures/thai_meeting_sample.wav')
assert sr == 16000              # sample rate
assert audio.ndim == 1          # mono (not stereo)
assert audio.dtype == np.float32 or audio.dtype == np.float64
assert 58 <= len(audio) / sr <= 62   # 60s ± 2s

# Reference transcripts must be UTF-8:
with open('fixtures/thai_meeting_sample.txt', encoding='utf-8') as f:
    text = f.read()
assert len(text) > 100          # not empty
```

If real audio is unavailable, use `tools/generate_test_fixtures.py` to create synthetic versions. Mark synthetic fixtures with `_synthetic` suffix. Lower thresholds apply for synthetic tests (see below).

## Test Thresholds

```python
# Real audio fixtures:
VAD_F1_MIN          = 0.80
VAD_RECALL_MIN      = 1.00   # FN must be ZERO
WHISPER_WER_MAX     = 0.15
CODESWITCHING_MIN   = 0.80   # EN terms preserved
ACTION_COVERAGE_MIN = 0.60
THAI_RATIO_MIN      = 0.90

# Synthetic audio fixtures (lower bar — not real speech):
VAD_F1_MIN_SYNTHETIC    = 0.70
WHISPER_WER_MAX_SYNTHETIC = 0.30   # synthetic voice is harder for Whisper
```

## Test Naming Convention

```python
# Pattern: test_{component}_{what_it_tests}
def test_vad_recall_zero_fn():        # zero false negatives
def test_vad_f1_above_threshold():
def test_vad_rtf_under_001():
def test_rnnoise_frame_size_480():
def test_whisper_wer_thai_real():     # _real = requires real fixture
def test_whisper_codeswitching():
def test_llama_thai_output_ratio():
def test_summarizer_action_coverage():
def test_pipeline_memory_sequential_load():
```

## Required Markers

```python
import pytest

@pytest.mark.requires_model         # skip if model files not present
@pytest.mark.requires_real_audio    # skip if only synthetic fixtures
@pytest.mark.slow                   # > 10s, excluded from fast CI run

# Run fast tests only:
# pytest tests/unit/ -v -m "not slow and not requires_model"

# Run all tests with models:
# pytest tests/ -v --timeout=300
```

## Conftest.py (Must Exist)

```python
# tests/conftest.py
import pytest
import numpy as np
from pathlib import Path

FIXTURES = Path(__file__).parent / 'fixtures'
MODELS   = Path(__file__).parent.parent / 'dist' / 'models'

@pytest.fixture
def thai_meeting_audio():
    """Load thai_meeting_sample.wav as float32 numpy array."""
    import soundfile as sf
    audio, sr = sf.read(FIXTURES / 'thai_meeting_sample.wav', dtype='float32')
    assert sr == 16000, f"Expected 16kHz, got {sr}Hz"
    return audio

@pytest.fixture
def model_available(model_name):
    path = MODELS / model_name
    if not path.exists():
        pytest.skip(f"Model not available: {model_name}")
    return str(path)
```

## Memory Leak Tests (Required for C Bindings)

```python
# Every C binding test file must include this test
import tracemalloc

def test_no_memory_leak_after_100_cycles():
    """C binding must not leak memory over repeated use."""
    tracemalloc.start()
    snapshot1 = tracemalloc.take_snapshot()

    binding = VadBinding()  # or whichever binding
    for _ in range(100):
        frame = np.random.randn(480).astype(np.float32) * 0.1
        binding.process(frame)
    binding.destroy()

    snapshot2 = tracemalloc.take_snapshot()
    tracemalloc.stop()

    top_stats = snapshot2.compare_to(snapshot1, 'lineno')
    total_growth_kb = sum(s.size_diff for s in top_stats) / 1024
    assert total_growth_kb < 100, f"Memory grew by {total_growth_kb:.1f}KB in 100 cycles"
```