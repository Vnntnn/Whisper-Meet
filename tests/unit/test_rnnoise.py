"""
tests/unit/test_rnnoise.py — Unit tests for librnnoise.so

Requires: dist/librnnoise.so built at project root.
Run: python -m pytest tests/unit/test_rnnoise.py -v
"""

import ctypes
import os
import time
import numpy as np
import pytest

# ── binding ────────────────────────────────────────────────────────────────

_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
_LIB_PATH  = os.path.join(_REPO_ROOT, "dist", "librnnoise.so")


class RNNoiseBinding:
    """ctypes binding for librnnoise.so — follows VadBinding pattern."""

    def __init__(self):
        self._lib = ctypes.CDLL(_LIB_PATH)

        # int rnnoise_get_frame_size(void)
        self._lib.rnnoise_get_frame_size.restype  = ctypes.c_int
        self._lib.rnnoise_get_frame_size.argtypes = []

        # int rnnoise_get_size(void)
        self._lib.rnnoise_get_size.restype  = ctypes.c_int
        self._lib.rnnoise_get_size.argtypes = []

        # DenoiseState* rnnoise_create(RNNModel* model)  — NULL = default model
        self._lib.rnnoise_create.restype  = ctypes.c_void_p
        self._lib.rnnoise_create.argtypes = [ctypes.c_void_p]

        # void rnnoise_destroy(DenoiseState* st)
        self._lib.rnnoise_destroy.restype  = None
        self._lib.rnnoise_destroy.argtypes = [ctypes.c_void_p]

        # float rnnoise_process_frame(DenoiseState* st, float* out, const float* in)
        self._lib.rnnoise_process_frame.restype  = ctypes.c_float
        self._lib.rnnoise_process_frame.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(ctypes.c_float),
            ctypes.POINTER(ctypes.c_float),
        ]

        # RNNModel* rnnoise_model_from_filename(const char* filename)
        self._lib.rnnoise_model_from_filename.restype  = ctypes.c_void_p
        self._lib.rnnoise_model_from_filename.argtypes = [ctypes.c_char_p]

        # void rnnoise_model_free(RNNModel* model)
        self._lib.rnnoise_model_free.restype  = None
        self._lib.rnnoise_model_free.argtypes = [ctypes.c_void_p]

        self._frame_size = self._lib.rnnoise_get_frame_size()
        self._state = self._lib.rnnoise_create(None)
        assert self._state is not None, "rnnoise_create() returned NULL"

    @property
    def frame_size(self) -> int:
        return self._frame_size

    def process(self, frame: np.ndarray) -> tuple[np.ndarray, float]:
        """Process one frame. Returns (denoised_frame, vad_probability)."""
        frame_in = np.ascontiguousarray(frame, dtype=np.float32)
        frame_out = np.zeros(self._frame_size, dtype=np.float32)
        ptr_in  = frame_in.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
        ptr_out = frame_out.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
        vad_prob = self._lib.rnnoise_process_frame(self._state, ptr_out, ptr_in)
        return frame_out, float(vad_prob)

    def destroy(self):
        if self._state is not None:
            self._lib.rnnoise_destroy(self._state)
            self._state = None

    def __del__(self):
        self.destroy()


# ── helpers ────────────────────────────────────────────────────────────────

SAMPLE_RATE = 16000


# ── tests ──────────────────────────────────────────────────────────────────

def test_rnnoise_smoke():
    """RNNoiseBinding() creates and destroy() does not crash."""
    rnn = RNNoiseBinding()
    rnn.destroy()


def test_rnnoise_frame_size():
    """rnnoise_get_frame_size() must return exactly 480."""
    rnn = RNNoiseBinding()
    assert rnn.frame_size == 480, (
        f"Expected frame size 480, got {rnn.frame_size}"
    )
    rnn.destroy()


def test_rnnoise_process():
    """process() accepts 480-sample float32 input and returns same-length output."""
    rnn = RNNoiseBinding()
    frame_size = rnn.frame_size

    # Use a noisy speech-like signal: 200Hz sine + white noise
    t = np.arange(frame_size, dtype=np.float32) / SAMPLE_RATE
    signal = 0.3 * np.sin(2 * np.pi * 200 * t).astype(np.float32)
    noise  = (0.05 * np.random.default_rng(42).standard_normal(frame_size)).astype(np.float32)
    frame  = signal + noise

    out, vad_prob = rnn.process(frame)

    assert len(out) == frame_size, (
        f"Output length {len(out)} != input length {frame_size}"
    )
    assert out.dtype == np.float32, f"Output dtype {out.dtype} is not float32"
    assert 0.0 <= vad_prob <= 1.0, f"VAD probability {vad_prob} out of [0, 1]"

    rnn.destroy()


def test_rnnoise_no_memory_leak():
    """RNNoiseBinding must not leak Python-side memory over 100 process cycles."""
    import tracemalloc
    rng = np.random.default_rng(7)
    tracemalloc.start()
    snap1 = tracemalloc.take_snapshot()

    rnn = RNNoiseBinding()
    for _ in range(100):
        frame = rng.standard_normal(rnn.frame_size).astype(np.float32) * 0.1
        rnn.process(frame)
    rnn.destroy()

    snap2 = tracemalloc.take_snapshot()
    tracemalloc.stop()
    growth_kb = sum(s.size_diff for s in snap2.compare_to(snap1, "lineno")) / 1024
    assert growth_kb < 100, f"Python memory grew {growth_kb:.1f}KB over 100 RNNoise cycles"


def test_rnnoise_rtf():
    """1000 frames × 480 samples (30s audio) completes in < 1500ms. Prints RTF."""
    rnn = RNNoiseBinding()
    frame_size = rnn.frame_size

    N_FRAMES    = 1000
    AUDIO_SECS  = N_FRAMES * frame_size / SAMPLE_RATE   # 30.0 s
    MAX_WALL_MS = 1500.0

    rng = np.random.default_rng(0)
    frames = [
        (0.3 * np.sin(2 * np.pi * 200 * np.arange(frame_size) / SAMPLE_RATE)
         + 0.05 * rng.standard_normal(frame_size)).astype(np.float32)
        for _ in range(N_FRAMES)
    ]

    t0 = time.perf_counter()
    for frame in frames:
        rnn.process(frame)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    rtf = (elapsed_ms / 1000.0) / AUDIO_SECS
    print(f"\n  RTF = {rtf:.5f}×  ({elapsed_ms:.1f} ms for {AUDIO_SECS:.0f}s audio)")

    assert elapsed_ms < MAX_WALL_MS, (
        f"RNNoise too slow: {elapsed_ms:.1f} ms for {AUDIO_SECS:.0f}s audio "
        f"(RTF={rtf:.4f}×, limit=0.05×)"
    )

    rnn.destroy()
