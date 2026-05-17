"""
tests/conftest.py — Shared pytest fixtures and marks for the AMA test suite.
Per tests/CLAUDE.md: fixtures load WAV files and expose model paths.
"""
import wave
from pathlib import Path

import numpy as np
import pytest

FIXTURES = Path(__file__).parent / "fixtures"
MODELS   = Path(__file__).parent.parent / "dist" / "models"

# ── Custom markers ──────────────────────────────────────────────────────────

def pytest_configure(config):
    config.addinivalue_line("markers", "requires_model: skip if model files not present")
    config.addinivalue_line("markers", "requires_real_audio: skip if only synthetic fixtures")
    config.addinivalue_line("markers", "slow: test takes > 10s")


# ── WAV loader helper ───────────────────────────────────────────────────────

def load_wav(path: Path) -> tuple[np.ndarray, int]:
    """Load a WAV file and return (float32 array, sample_rate)."""
    with wave.open(str(path), "r") as wf:
        sr = wf.getframerate()
        n_frames = wf.getnframes()
        n_channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        raw = wf.readframes(n_frames)

    if sampwidth == 2:
        pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    elif sampwidth == 4:
        pcm = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2**31
    else:
        raise ValueError(f"Unsupported sample width: {sampwidth}")

    if n_channels > 1:
        pcm = pcm.reshape(-1, n_channels)[:, 0]  # take first channel

    return pcm, sr


# ── Audio fixtures ──────────────────────────────────────────────────────────

@pytest.fixture(scope="session")
def thai_meeting_audio() -> np.ndarray:
    """60s synthetic Thai meeting audio at 16kHz float32."""
    path = FIXTURES / "thai_meeting_sample.wav"
    if not path.exists():
        pytest.skip(f"Fixture not found: {path}. Run tests/fixtures/generate_fixtures.py first.")
    audio, sr = load_wav(path)
    assert sr == 16000, f"Expected 16kHz, got {sr}Hz"
    assert 58 <= len(audio) / sr <= 62, f"Expected ~60s, got {len(audio)/sr:.1f}s"
    return audio


@pytest.fixture(scope="session")
def thai_english_audio() -> np.ndarray:
    """60s synthetic code-switching (Thai+EN) audio at 16kHz float32."""
    path = FIXTURES / "thai_english_mixed.wav"
    if not path.exists():
        pytest.skip(f"Fixture not found: {path}")
    audio, sr = load_wav(path)
    assert sr == 16000
    return audio


@pytest.fixture(scope="session")
def noisy_meeting_audio() -> np.ndarray:
    """60s synthetic noisy meeting audio at 16kHz float32 (~8dB SNR)."""
    path = FIXTURES / "noisy_meeting.wav"
    if not path.exists():
        pytest.skip(f"Fixture not found: {path}")
    audio, sr = load_wav(path)
    assert sr == 16000
    return audio


@pytest.fixture(scope="session")
def silence_audio() -> np.ndarray:
    """30s silence at 16kHz float32."""
    path = FIXTURES / "silence.wav"
    if not path.exists():
        pytest.skip(f"Fixture not found: {path}")
    audio, sr = load_wav(path)
    assert sr == 16000
    return audio


@pytest.fixture(scope="session")
def two_speaker_audio() -> np.ndarray:
    """120s two-speaker alternating audio at 16kHz float32."""
    path = FIXTURES / "two_speaker.wav"
    if not path.exists():
        pytest.skip(f"Fixture not found: {path}")
    audio, sr = load_wav(path)
    assert sr == 16000
    return audio


# ── Text fixtures ───────────────────────────────────────────────────────────

@pytest.fixture(scope="session")
def thai_meeting_transcript() -> str:
    path = FIXTURES / "thai_meeting_sample.txt"
    if not path.exists():
        pytest.skip(f"Fixture not found: {path}")
    return path.read_text(encoding="utf-8")


@pytest.fixture(scope="session")
def thai_meeting_actions() -> list[str]:
    path = FIXTURES / "thai_meeting_actions.txt"
    if not path.exists():
        pytest.skip(f"Fixture not found: {path}")
    return [line.strip() for line in path.read_text(encoding="utf-8").splitlines()
            if line.strip()]


# ── Model path helpers ──────────────────────────────────────────────────────

@pytest.fixture(scope="session")
def stt_tiny_model() -> str:
    path = MODELS / "stt" / "ggml-tiny.bin"
    if not path.exists():
        pytest.skip(f"STT tiny model not found: {path}")
    return str(path)


@pytest.fixture(scope="session")
def llm_05b_model() -> str:
    path = MODELS / "llm" / "qwen2.5-0.5b-instruct-q4_k_m.gguf"
    if not path.exists():
        pytest.skip(f"LLM 0.5B model not found: {path}")
    return str(path)
