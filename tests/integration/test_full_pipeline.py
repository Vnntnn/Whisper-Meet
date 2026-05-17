"""
tests/integration/test_full_pipeline.py
Integration tests for the VAD → RNNoise → Whisper pipeline.

Requirements:
  dist/libvad.so, dist/librnnoise.so, dist/libwhisper.so

Run:
  pytest tests/integration/test_full_pipeline.py -v
"""

import sys
import os
import math
import time

import numpy as np

# Add unit test directory to path so we can reuse the ctypes bindings.
_UNIT_DIR = os.path.join(os.path.dirname(__file__), "..", "unit")
sys.path.insert(0, _UNIT_DIR)

import pytest
from test_vad import VadBinding
from test_rnnoise import RNNoiseBinding
from test_whisper_binding import WhisperBinding

SAMPLE_RATE    = 16_000
FRAME_SIZE     = 480          # 30 ms per frame — matches RNNoise
CHUNK_SECS     = 30
CHUNK_SAMPLES  = SAMPLE_RATE * CHUNK_SECS   # 480 000
CHUNK_FRAMES   = CHUNK_SAMPLES // FRAME_SIZE
MIN_SPEECH_RATIO = 0.05


# ── Minimal pipeline class mirroring pipeline.rs logic ───────────────────────

class FullPipeline:
    """Python equivalent of pipeline.rs for integration testing.

    VAD gate → RNNoise denoising → 30 s chunk accumulation → Whisper dispatch.
    """

    def __init__(self, use_whisper: bool = False):
        self.vad     = VadBinding()
        self.rnnoise = RNNoiseBinding()
        self.whisper = WhisperBinding(stub=not use_whisper)

        self.whisper_called   = False
        self.segments: list   = []

        self._chunk: list[float] = []
        self._speech_frames  = 0
        self._total_frames   = 0

    def process_frame(self, frame: np.ndarray) -> None:
        """Route one 480-sample frame through the pipeline."""
        assert len(frame) == FRAME_SIZE, (
            f"Expected {FRAME_SIZE} samples, got {len(frame)}"
        )

        # ── VAD gate (CONSTRAINT-05) ─────────────────────────────────────────
        result   = self.vad.process(frame)
        is_speech = bool(result.is_speech)

        self._total_frames += 1
        if is_speech:
            self._speech_frames += 1

        if not is_speech:
            return  # silence discarded — never reaches RNNoise or Whisper

        # ── RNNoise denoising ────────────────────────────────────────────────
        denoised, _vad_prob = self.rnnoise.process(frame)
        self._chunk.extend(denoised.tolist())

        # ── 30 s chunk dispatch ──────────────────────────────────────────────
        if len(self._chunk) >= CHUNK_SAMPLES:
            self._dispatch_chunk()

    def flush(self) -> None:
        """Flush any remaining samples at end of recording."""
        if self._chunk:
            self._dispatch_chunk()

    def _dispatch_chunk(self) -> None:
        ratio = self._speech_frames / max(self._total_frames, 1)
        buf   = np.array(self._chunk, dtype=np.float32)
        self._chunk          = []
        self._speech_frames  = 0
        self._total_frames   = 0

        # CONSTRAINT-05: reject silent chunks before Whisper.
        if ratio < MIN_SPEECH_RATIO:
            return

        self.whisper_called = True
        segs = self.whisper.transcribe(buf)
        self.segments.extend(segs)

    @property
    def current_speech_ratio(self) -> float:
        return self._speech_frames / max(self._total_frames, 1)


# ── Audio helpers ─────────────────────────────────────────────────────────────

def silence_frames(n: int) -> list[np.ndarray]:
    return [np.zeros(FRAME_SIZE, dtype=np.float32) for _ in range(n)]


def sine_frames(n: int, freq_hz: float = 440.0, amplitude: float = 0.3) -> list[np.ndarray]:
    """n frames of a single-frequency sine wave."""
    t = np.arange(n * FRAME_SIZE, dtype=np.float32) / SAMPLE_RATE
    wave = (amplitude * np.sin(2 * np.pi * freq_hz * t)).reshape(n, FRAME_SIZE)
    return list(wave)


# ── Tests ─────────────────────────────────────────────────────────────────────

class TestVadGate:
    """CONSTRAINT-05: silence must never reach Whisper."""

    def test_silence_never_reaches_whisper(self):
        """Feeding silence-only frames must not trigger a Whisper call."""
        pipe = FullPipeline(use_whisper=False)
        # Feed slightly more than one chunk of pure silence.
        for frame in silence_frames(CHUNK_FRAMES + 50):
            pipe.process_frame(frame)
        pipe.flush()
        assert not pipe.whisper_called, (
            "Whisper was called on a silent chunk — CONSTRAINT-05 violated"
        )

    def test_speech_chunk_reaches_whisper(self):
        """A chunk with enough sine-wave speech must be sent to Whisper."""
        pipe = FullPipeline(use_whisper=False)
        # One full chunk worth of a 440 Hz tone (high energy → VAD fires).
        for frame in sine_frames(CHUNK_FRAMES):
            pipe.process_frame(frame)
        pipe.flush()
        # After a full 30 s chunk of speech, Whisper must have been called.
        assert pipe.whisper_called, (
            "Speech chunk was not dispatched to Whisper — VAD gate too aggressive"
        )

    def test_mixed_chunk_dispatched(self):
        """50 % sine + 50 % silence → speech_ratio well above 5 % → dispatched."""
        pipe = FullPipeline(use_whisper=False)
        half = CHUNK_FRAMES // 2
        for frame in sine_frames(half):
            pipe.process_frame(frame)
        for frame in silence_frames(half):
            pipe.process_frame(frame)
        pipe.flush()
        assert pipe.whisper_called, (
            "Mixed chunk with sufficient speech ratio was not dispatched to Whisper"
        )


class TestRtf:
    """RTF ≤ 0.5× for 30 s of audio processed through the stub pipeline."""

    def test_pipeline_rtf_under_half(self):
        """30 s of sine audio through stub pipeline must complete in < 15 s."""
        pipe = FullPipeline(use_whisper=False)

        audio_secs = 30.0
        n_frames   = int(audio_secs * SAMPLE_RATE / FRAME_SIZE)
        frames     = sine_frames(n_frames)

        t0 = time.perf_counter()
        for frame in frames:
            pipe.process_frame(frame)
        pipe.flush()
        elapsed = time.perf_counter() - t0

        rtf = elapsed / audio_secs
        assert rtf < 0.5, (
            f"Pipeline RTF {rtf:.4f}× exceeds 0.5× target for {audio_secs}s audio "
            f"(elapsed {elapsed:.2f}s)"
        )
