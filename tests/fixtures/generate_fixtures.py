#!/usr/bin/env python3
"""
tests/fixtures/generate_fixtures.py
=====================================
Generate synthetic audio and text fixtures for the test suite.

Real audio is unavailable in this environment, so we create synthetic versions.
Synthetic thresholds apply for VAD and Whisper tests (see tests/CLAUDE.md).

Usage:
  python tests/fixtures/generate_fixtures.py

Output files written to the same directory as this script:
  thai_meeting_sample.wav     (16kHz mono, 60s, speech-like)
  thai_english_mixed.wav      (16kHz mono, 60s, speech-like, higher freq)
  noisy_meeting.wav           (16kHz mono, 60s, speech + white noise)
  silence.wav                 (16kHz mono, 30s, pure silence)
  two_speaker.wav             (16kHz mono, 120s, two alternating patterns)
  thai_meeting_sample.txt     reference transcript (UTF-8)
  thai_meeting_actions.txt    expected action items (one per line)
  thai_english_mixed.txt      code-switching reference transcript

All .wav files are 16-bit PCM, mono, 16000 Hz.
"""

import struct
import wave
from pathlib import Path

import numpy as np

FIXTURES = Path(__file__).parent
SR = 16000


def write_wav(path: Path, audio: np.ndarray, sr: int = SR) -> None:
    """Write float32 numpy array to 16-bit PCM WAV file."""
    pcm = np.clip(audio, -1.0, 1.0)
    pcm_int16 = (pcm * 32767).astype(np.int16)
    with wave.open(str(path), "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)   # 16-bit
        wf.setframerate(sr)
        wf.writeframes(pcm_int16.tobytes())
    size_kb = path.stat().st_size / 1024
    print(f"  Wrote {path.name:35s}  {len(audio)/sr:.0f}s  {size_kb:.0f}KB")


def speech_signal(duration_s: float, f0: float = 200.0, seed: int = 0) -> np.ndarray:
    """Synthesize speech-like signal: fundamental + harmonics + AM envelope."""
    rng = np.random.default_rng(seed)
    n = int(SR * duration_s)
    t = np.arange(n, dtype=np.float64) / SR

    # Harmonics
    sig = (0.30 * np.sin(2 * np.pi * f0 * t)
           + 0.15 * np.sin(2 * np.pi * 2 * f0 * t)
           + 0.08 * np.sin(2 * np.pi * 3 * f0 * t)
           + 0.04 * np.sin(2 * np.pi * 4 * f0 * t))

    # Amplitude modulation (syllable rate ~4 Hz)
    am = 0.55 + 0.45 * np.sin(2 * np.pi * 4.0 * t)

    # Light noise
    noise = 0.015 * rng.standard_normal(n)
    return np.clip((sig * am + noise), -1.0, 1.0).astype(np.float32)


def silence_signal(duration_s: float) -> np.ndarray:
    """Pure silence."""
    return np.zeros(int(SR * duration_s), dtype=np.float32)


def noisy_signal(clean: np.ndarray, snr_db: float = 8.0, seed: int = 1) -> np.ndarray:
    """Add white noise to clean signal at specified SNR."""
    rng = np.random.default_rng(seed)
    signal_power = np.mean(clean ** 2)
    noise_power = signal_power / (10 ** (snr_db / 10))
    noise = np.sqrt(noise_power) * rng.standard_normal(len(clean)).astype(np.float32)
    return np.clip(clean + noise, -1.0, 1.0).astype(np.float32)


def two_speaker_signal(duration_s: float = 120.0) -> np.ndarray:
    """Alternate between two speaker-like signals every ~10s."""
    n = int(SR * duration_s)
    out = np.zeros(n, dtype=np.float32)
    segment = int(SR * 10)   # 10s per speaker turn
    spk_a = speech_signal(duration_s + 1, f0=180.0, seed=2)
    spk_b = speech_signal(duration_s + 1, f0=260.0, seed=3)

    for start in range(0, n, segment):
        end = min(start + segment, n)
        turn = start // segment
        if turn % 2 == 0:
            out[start:end] = spk_a[start:end]
        else:
            out[start:end] = spk_b[start:end]
    return out


def write_text(path: Path, content: str) -> None:
    path.write_text(content, encoding="utf-8")
    print(f"  Wrote {path.name:35s}  {len(content)} chars")


def main() -> None:
    print("Generating synthetic test fixtures...")

    # ── Audio files ──────────────────────────────────────────────────────────

    write_wav(FIXTURES / "thai_meeting_sample.wav",
              speech_signal(60.0, f0=200.0, seed=0))

    write_wav(FIXTURES / "thai_english_mixed.wav",
              speech_signal(60.0, f0=220.0, seed=4))

    clean = speech_signal(60.0, f0=190.0, seed=5)
    write_wav(FIXTURES / "noisy_meeting.wav",
              noisy_signal(clean, snr_db=8.0, seed=6))

    write_wav(FIXTURES / "silence.wav",
              silence_signal(30.0))

    write_wav(FIXTURES / "two_speaker.wav",
              two_speaker_signal(120.0))

    # ── Text fixtures ────────────────────────────────────────────────────────

    write_text(FIXTURES / "thai_meeting_sample.txt", """\
ที่ประชุมวันนี้มีวาระสำคัญ 3 เรื่อง
ประการแรก ทีมวิศวกรรมจะทำการ deploy ระบบ API ใหม่บน server ภายในสิ้นสัปดาห์
ประการที่สอง จะต้องทำ database migration ก่อนวันศุกร์เวลา 18:00
ประการที่สาม มอบหมายให้คุณสมชายทำ documentation และส่ง deploy รายงานภายใน 3 วัน
สรุปมติที่ประชุม: ตกลงว่าจะทำ deploy ทุก sprint และกำหนด deadline เป็นทุกวันศุกร์
""")

    write_text(FIXTURES / "thai_meeting_actions.txt", """\
deploy API ระบบใหม่บน server
ทำ database migration ก่อนวันศุกร์
ทำ documentation และส่งรายงาน
กำหนด deadline deploy ทุกวันศุกร์
""")

    write_text(FIXTURES / "thai_english_mixed.txt", """\
ทีมงานอภิปราย deploy strategy บน cloud infrastructure
ตกลงใช้ API gateway สำหรับ microservices architecture
database จะย้ายไปบน server ใหม่ในเดือนหน้า
deadline ของ release cycle คือสิ้นเดือน
""")

    print(f"\nDone — {len(list(FIXTURES.glob('*.wav')))} WAV files, "
          f"{len(list(FIXTURES.glob('*.txt')))} text files in {FIXTURES}")


if __name__ == "__main__":
    main()
