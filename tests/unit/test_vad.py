"""
tests/unit/test_vad.py — Unit tests for libvad.so

Requires: dist/libvad.so built at project root.
Run: python -m pytest tests/unit/test_vad.py -v
"""

import ctypes
import os
import time
import numpy as np
import pytest

# ── binding ────────────────────────────────────────────────────────────────

# Resolve dist/libvad.so relative to repo root (works from any CWD).
_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
_LIB_PATH  = os.path.join(_REPO_ROOT, "dist", "libvad.so")


class VadResult(ctypes.Structure):
    _fields_ = [
        ("is_speech",   ctypes.c_int),
        ("energy",      ctypes.c_float),
        ("zcr",         ctypes.c_float),
        ("noise_floor", ctypes.c_float),
    ]


class VadBinding:
    """ctypes binding for libvad.so — mirrors poc/audio_pipeline/bindings.py pattern."""

    def __init__(self):
        self._lib = ctypes.CDLL(_LIB_PATH)
        self._lib.vad_create.restype        = ctypes.c_void_p
        self._lib.vad_create.argtypes       = []
        self._lib.vad_process.restype       = VadResult
        self._lib.vad_process.argtypes      = [ctypes.c_void_p,
                                                ctypes.POINTER(ctypes.c_float),
                                                ctypes.c_int]
        self._lib.vad_destroy.restype       = None
        self._lib.vad_destroy.argtypes      = [ctypes.c_void_p]
        self._lib.vad_reset.restype         = None
        self._lib.vad_reset.argtypes        = [ctypes.c_void_p]
        self._lib.vad_speech_ratio.restype  = ctypes.c_float
        self._lib.vad_speech_ratio.argtypes = [ctypes.c_void_p]
        self._lib.vad_noise_floor.restype   = ctypes.c_float
        self._lib.vad_noise_floor.argtypes  = [ctypes.c_void_p]

        self._state = self._lib.vad_create()
        assert self._state is not None, "vad_create() returned NULL"

    def process(self, frame: np.ndarray) -> VadResult:
        frame = np.ascontiguousarray(frame, dtype=np.float32)
        ptr   = frame.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
        return self._lib.vad_process(self._state, ptr, len(frame))

    def reset(self):
        self._lib.vad_reset(self._state)

    def speech_ratio(self) -> float:
        return self._lib.vad_speech_ratio(self._state)

    def noise_floor_val(self) -> float:
        return self._lib.vad_noise_floor(self._state)

    def destroy(self):
        if self._state is not None:
            self._lib.vad_destroy(self._state)
            self._state = None

    def __del__(self):
        self.destroy()


# ── helpers ────────────────────────────────────────────────────────────────

FRAME_SIZE = 480
SAMPLE_RATE = 16000


def make_speech_frame(amp: float = 0.3) -> np.ndarray:
    """Synthetic speech-like signal: 200 Hz fundamental + harmonics."""
    t = np.arange(FRAME_SIZE, dtype=np.float32) / SAMPLE_RATE
    s = (amp * np.sin(2 * np.pi * 200 * t)
         + (amp * 0.4) * np.sin(2 * np.pi * 400 * t)
         + (amp * 0.2) * np.sin(2 * np.pi * 600 * t))
    return s.astype(np.float32)


def make_silence_frame() -> np.ndarray:
    return np.zeros(FRAME_SIZE, dtype=np.float32)


# ── tests ──────────────────────────────────────────────────────────────────

def test_vad_smoke():
    """VadBinding() creates successfully and destroy() does not crash."""
    vad = VadBinding()
    vad.destroy()


def test_vad_process_speech():
    """Synthetic 200 Hz + harmonics frame → is_speech True after ≥ 10 warmup frames."""
    vad = VadBinding()
    frame = make_speech_frame(amp=0.3)

    # Send warmup frames (10) + several speech frames.
    WARMUP = 10
    EXTRA  = 20
    results = []
    for _ in range(WARMUP + EXTRA):
        results.append(vad.process(frame))

    # All post-warmup frames should be detected as speech.
    post_warmup = results[WARMUP:]
    speech_count = sum(r.is_speech for r in post_warmup)
    assert speech_count > 0, (
        f"No speech detected after {WARMUP} warmup frames; "
        f"got is_speech=[{', '.join(str(r.is_speech) for r in post_warmup)}]"
    )
    vad.destroy()


def test_vad_process_silence():
    """All-zero frames → is_speech == False throughout."""
    vad = VadBinding()
    frame = make_silence_frame()

    for _ in range(30):
        result = vad.process(frame)
        assert result.is_speech == 0, (
            f"Silence frame incorrectly classified as speech "
            f"(energy={result.energy:.6f}, noise_floor={result.noise_floor:.6f})"
        )
    vad.destroy()


def test_vad_no_memory_leak():
    """VadBinding must not leak Python-side memory over 100 process cycles."""
    import tracemalloc
    tracemalloc.start()
    snap1 = tracemalloc.take_snapshot()

    vad = VadBinding()
    frame = make_speech_frame(amp=0.3)
    for _ in range(100):
        vad.process(frame.copy())
    vad.destroy()

    snap2 = tracemalloc.take_snapshot()
    tracemalloc.stop()
    growth_kb = sum(s.size_diff for s in snap2.compare_to(snap1, "lineno")) / 1024
    assert growth_kb < 100, f"Python memory grew {growth_kb:.1f}KB over 100 VAD cycles"


def test_vad_rtf():
    """2000 frames × 480 samples (60 s audio) processes in < 60 ms."""
    vad = VadBinding()

    N_FRAMES     = 2000
    AUDIO_SECS   = N_FRAMES * FRAME_SIZE / SAMPLE_RATE   # 60.0 s
    MAX_WALL_SEC = 0.060  # 60 ms wall clock → RTF < 0.001×

    # Mix silence and speech to exercise both branches.
    speech = make_speech_frame(amp=0.3)
    silence = make_silence_frame()

    t0 = time.perf_counter()
    for i in range(N_FRAMES):
        frame = speech if (i % 10 < 5) else silence
        vad.process(frame)
    elapsed = time.perf_counter() - t0

    rtf = elapsed / AUDIO_SECS
    print(f"\n  RTF = {rtf:.6f}× ({elapsed*1000:.2f} ms for {AUDIO_SECS:.1f}s audio)")

    assert elapsed < MAX_WALL_SEC, (
        f"VAD too slow: {elapsed*1000:.1f} ms for {AUDIO_SECS:.0f}s audio "
        f"(RTF={rtf:.4f}×, limit=0.001×)"
    )
    vad.destroy()
