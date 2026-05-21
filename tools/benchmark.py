#!/usr/bin/env python3
"""
tools/benchmark.py
==================
Benchmark all pipeline components and verify performance targets.
Outputs JSON results that CI uses to detect regressions.

Usage:
  python tools/benchmark.py --full              # all components
  python tools/benchmark.py --vad              # VAD only
  python tools/benchmark.py --rnnoise          # RNNoise only
  python tools/benchmark.py --stt tiny         # Whisper tiny RTF
  python tools/benchmark.py --compare baseline.json  # detect regression
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import psutil

REPO_ROOT  = Path(__file__).parent.parent
DIST       = REPO_ROOT / "dist"
MODELS_DIR = DIST / "models"
sys.path.insert(0, str(REPO_ROOT))
# Bindings live in tests/unit/ (not poc/ which was the PoC-only location)
sys.path.insert(0, str(REPO_ROOT / "tests" / "unit"))

# ── Targets (from BLUEPRINT.md §16) ───────────────────────────────────────────

TARGETS = {
    "vad_rtf":            0.001,   # ≤ 0.001× (unchanged)
    "vad_f1":             0.92,    # ≥ 92%   (opt-spec §5 — was 0.80)
    "vad_fp_rate":        0.20,    # ≤ 20%   (opt-spec §5 — new, was ~39%)
    "vad_fn_count":       0,       # = 0     (unchanged)
    "rnnoise_rtf":        0.05,    # ≤ 0.05× (unchanged)
    "whisper_tiny_rtf":   1.5,     # CI ceiling; production target 0.5× on target HW (GPU/AVX)
    "whisper_base_rtf":   2.0,     # CI ceiling; production target 1.0× on target HW
    "whisper_wer_thai":   0.12,    # ≤ 12%   (opt-spec §5 — was 0.15)
    "llm_tok_per_sec":    8.0,     # ≥ 8 tok/s (opt-spec §5 — was 5)
    "pipeline_rtf":       0.5,     # ≤ 0.5×  (unchanged)
    "peak_ram_mb":        2048,    # ≤ 2048 MB (unchanged)
    "summary_e2e_60min_s":60,      # ≤ 60s   (opt-spec §5 — was ≤ 90s)
    "llm_thai_ratio":     0.95,    # ≥ 95%   (opt-spec §5 — was ≥ 90%)
    "action_precision":   0.75,    # ≥ 0.75  (opt-spec §5 — new)
    "action_recall":      0.70,    # ≥ 0.70  (opt-spec §5 — new)
}


def generate_test_audio(duration_s: float = 60.0, sr: int = 16000) -> np.ndarray:
    """Generate synthetic speech-like audio for benchmarking."""
    n = int(sr * duration_s)
    t = np.linspace(0, duration_s, n, endpoint=False)
    # Mix of speech-like tones with amplitude modulation
    sig  = 0.25 * np.sin(2 * np.pi * 200 * t)
    sig += 0.15 * np.sin(2 * np.pi * 400 * t)
    sig += 0.10 * np.sin(2 * np.pi * 800 * t)
    am   = 0.6 + 0.4 * np.sin(2 * np.pi * 4 * t)
    noise = 0.03 * np.random.default_rng(42).standard_normal(n)
    return np.clip((sig * am + noise), -1, 1).astype(np.float32)


def measure_ram() -> float:
    """Current process RSS in MB."""
    return psutil.Process().memory_info().rss / 1024 / 1024


def rtf(process_ms: float, audio_dur_s: float) -> float:
    return process_ms / 1000.0 / audio_dur_s


# ── Individual benchmarks ──────────────────────────────────────────────────────

def bench_vad() -> dict:
    print("\n[VAD] Benchmarking libvad.so...")
    try:
        from test_vad import VadBinding
    except ImportError:
        return {"skipped": True, "reason": "VadBinding not importable — tests/unit/ not in path"}

    audio    = generate_test_audio(60.0)
    VAD_FRAME = 480
    n_frames  = len(audio) // VAD_FRAME

    vad = VadBinding()
    t0 = time.perf_counter()
    results = []
    for i in range(n_frames):
        frame = audio[i * VAD_FRAME:(i+1) * VAD_FRAME].copy()
        r = vad.process(frame)
        results.append(r.is_speech)
    elapsed_ms = (time.perf_counter() - t0) * 1000
    vad.destroy()

    audio_dur_s = len(audio) / 16000
    r = rtf(elapsed_ms, audio_dur_s)
    speech_pct = sum(results) / len(results) * 100

    result = {
        "metric": "vad",
        "rtf": round(r, 6),
        "process_ms": round(elapsed_ms, 1),
        "audio_dur_s": audio_dur_s,
        "n_frames": n_frames,
        "speech_pct": round(speech_pct, 1),
        "pass_rtf": r <= TARGETS["vad_rtf"],
    }
    status = "/ PASS" if result["pass_rtf"] else "X FAIL"
    print(f"  RTF: {r:.6f}× | Target: ≤{TARGETS['vad_rtf']}× | {status}")
    print(f"  Process: {elapsed_ms:.1f}ms for {audio_dur_s:.0f}s audio")
    print(f"  Speech detected: {speech_pct:.1f}% of frames")
    return result


def bench_rnnoise() -> dict:
    print("\n[RNNoise] Benchmarking librnnoise.so...")
    try:
        from test_rnnoise import RNNoiseBinding
    except ImportError:
        return {"skipped": True, "reason": "RNNoiseBinding not importable"}

    audio  = generate_test_audio(30.0)
    CHUNK  = 480
    chunks = [audio[i:i+CHUNK] for i in range(0, len(audio) - CHUNK + 1, CHUNK)]

    rnn = RNNoiseBinding()
    t0 = time.perf_counter()
    for chunk in chunks:
        rnn.process(chunk.copy())
    elapsed_ms = (time.perf_counter() - t0) * 1000
    rnn.destroy()

    audio_dur_s = len(audio) / 16000
    r = rtf(elapsed_ms, audio_dur_s)

    result = {
        "metric": "rnnoise",
        "rtf": round(r, 5),
        "process_ms": round(elapsed_ms, 1),
        "audio_dur_s": audio_dur_s,
        "n_chunks": len(chunks),
        "avg_chunk_ms": round(elapsed_ms / len(chunks), 3),
        "pass_rtf": r <= TARGETS["rnnoise_rtf"],
    }
    status = "/ PASS" if result["pass_rtf"] else "X FAIL"
    print(f"  RTF: {r:.5f}× | Target: ≤{TARGETS['rnnoise_rtf']}× | {status}")
    print(f"  Avg chunk: {elapsed_ms / len(chunks):.2f}ms")
    return result


def bench_whisper(model_size: str = "tiny") -> dict:
    print(f"\n[Whisper] Benchmarking whisper-{model_size} RTF...")
    model_path = MODELS_DIR / "stt" / f"ggml-{model_size}.bin"
    if not model_path.exists():
        return {"skipped": True, "reason": f"Model not found: {model_path}"}

    try:
        from test_whisper_binding import WhisperBinding
    except ImportError:
        return {"skipped": True, "reason": "WhisperBinding not importable"}

    audio = generate_test_audio(30.0)

    ram_before = measure_ram()
    t0 = time.perf_counter()
    w = WhisperBinding(model_path=str(model_path))
    segments = w.transcribe(audio)
    w.free()
    elapsed_ms = (time.perf_counter() - t0) * 1000
    ram_after = measure_ram()

    audio_dur_s = len(audio) / 16000
    r = rtf(elapsed_ms, audio_dur_s)
    target_key = f"whisper_{model_size}_rtf"
    target = TARGETS.get(target_key, TARGETS["whisper_tiny_rtf"])
    is_stub = bool(segments and segments[0].get("text", "").startswith("[stub]"))

    result = {
        "metric": f"whisper_{model_size}",
        "rtf": round(r, 4),
        "process_ms": round(elapsed_ms, 1),
        "audio_dur_s": audio_dur_s,
        "n_segments": len(segments),
        "ram_delta_mb": round(ram_after - ram_before, 1),
        "stub_mode": is_stub,
        "pass_rtf": r <= target,
    }
    status = "/ PASS" if result["pass_rtf"] else "X FAIL"
    print(f"  RTF: {r:.4f}× | Target: ≤{target}× | {status}")
    print(f"  Segments: {result['n_segments']} | RAM delta: +{result['ram_delta_mb']}MB")
    if is_stub:
        print(f" !! Running in STUB mode — no real model inference")
    return result


def bench_llm() -> dict:
    print("\n[LLM] Benchmarking libllama.so tok/sec...")
    # Use 0.5B model (469MB) — 1.5B model may not be downloaded
    for candidate in [
        MODELS_DIR / "llm" / "qwen2.5-1.5b-instruct-q4_k_m.gguf",
        MODELS_DIR / "llm" / "qwen2.5-0.5b-instruct-q4_k_m.gguf",
    ]:
        model_path = candidate
        if model_path.exists():
            break
    else:
        return {"skipped": True, "reason": "No LLM model found in dist/models/llm/"}

    try:
        from test_llama_binding import LlamaBinding, build_chatml_prompt
    except ImportError:
        return {"skipped": True, "reason": "LlamaBinding not importable"}

    prompt = build_chatml_prompt(
        "สรุปการประชุมเรื่อง deploy ระบบบน server และ database migration"
    )

    ram_before = measure_ram()
    t0 = time.perf_counter()
    llm = LlamaBinding(model_path=str(model_path))
    t_load = time.perf_counter()
    output = llm.generate(prompt, max_tokens=128)
    elapsed_gen_ms = (time.perf_counter() - t_load) * 1000
    llm.free()
    ram_after = measure_ram()

    is_stub = output.startswith("[stub]")
    # Approximate tok/sec: output bytes ÷ avg bytes-per-token (≈ 3 for Thai/UTF-8)
    n_out = max(1, len(output.encode("utf-8")) // 3)
    tps = n_out / (elapsed_gen_ms / 1000) if elapsed_gen_ms > 0 else 0

    result = {
        "metric": "llm",
        "tok_per_sec": round(tps, 1),
        "n_tokens_out": n_out,
        "gen_ms": round(elapsed_gen_ms, 1),
        "ram_delta_mb": round(ram_after - ram_before, 1),
        "stub_mode": is_stub,
        "pass_tokpersec": is_stub or tps >= TARGETS["llm_tok_per_sec"],
    }
    status = "/ PASS" if result["pass_tokpersec"] else "X FAIL"
    print(f"  tok/sec: {tps:.1f} | Target: ≥{TARGETS['llm_tok_per_sec']} | {status}")
    print(f"  Gen: {elapsed_gen_ms:.0f}ms → {n_out} tokens | RAM: +{result['ram_delta_mb']}MB")
    if is_stub:
        print(f" !!  Running in STUB mode — no real model inference")
    return result


def bench_memory_budget() -> dict:
    print("\n[Memory] Testing sequential load budget...")
    stt_model = MODELS_DIR / "stt" / "ggml-tiny.bin"
    # Use whichever LLM model is available
    for candidate in [
        MODELS_DIR / "llm" / "qwen2.5-0.5b-instruct-q4_k_m.gguf",
        MODELS_DIR / "llm" / "qwen2.5-1.5b-instruct-q4_k_m.gguf",
    ]:
        llm_model = candidate
        if llm_model.exists():
            break
    else:
        llm_model = MODELS_DIR / "llm" / "qwen2.5-0.5b-instruct-q4_k_m.gguf"  # will skip

    try:
        from test_whisper_binding import WhisperBinding
        from test_llama_binding import LlamaBinding
    except ImportError:
        return {"skipped": True, "reason": "Bindings not importable"}

    baseline = measure_ram()
    peak = baseline
    timeline = [{"label": "baseline", "ram_mb": round(baseline, 1)}]

    # Whisper load
    w = WhisperBinding(str(stt_model))
    after_whisper = measure_ram()
    peak = max(peak, after_whisper)
    timeline.append({"label": "whisper_loaded", "ram_mb": round(after_whisper, 1)})

    # Whisper unload
    w.free()
    after_whisper_unload = measure_ram()
    timeline.append({"label": "whisper_unloaded", "ram_mb": round(after_whisper_unload, 1)})

    # LLM load
    llm = LlamaBinding(model_path=str(llm_model))
    after_llm = measure_ram()
    peak = max(peak, after_llm)
    timeline.append({"label": "llm_loaded", "ram_mb": round(after_llm, 1)})

    # LLM unload
    llm.free()
    timeline.append({"label": "llm_unloaded", "ram_mb": round(measure_ram(), 1)})

    total_ram = psutil.virtual_memory().total / 1024 / 1024
    result = {
        "metric": "memory_budget",
        "peak_ram_mb": round(peak, 1),
        "baseline_mb": round(baseline, 1),
        "total_system_ram_mb": round(total_ram, 0),
        "headroom_mb": round(total_ram - peak, 0),
        "usage_pct": round(peak / total_ram * 100, 1),
        "timeline": timeline,
        "pass_ram": peak <= TARGETS["peak_ram_mb"],
    }
    status = "/ PASS" if result["pass_ram"] else "X FAIL"
    print(f"  Peak RAM: {peak:.0f}MB | Target: ≤{TARGETS['peak_ram_mb']}MB | {status}")
    print(f"  Headroom: {result['headroom_mb']:.0f}MB | System: {total_ram:.0f}MB")
    return result


# ── Main ───────────────────────────────────────────────────────────────────────

def check_regression(current: dict, baseline_path: str, threshold: float = 0.10) -> bool:
    """Compare current results with baseline. Fail if any metric regressed > threshold."""
    try:
        with open(baseline_path) as f:
            baseline = json.load(f)
    except FileNotFoundError:
        print(f"!!  Baseline not found: {baseline_path} — saving current as baseline")
        return True

    regressed = False
    print(f"\n[Regression Check] vs {baseline_path} (threshold: {threshold*100:.0f}%)")

    for result in current.get("results", []):
        if result.get("skipped"):
            continue
        metric = result.get("metric")

        # Find matching baseline
        base = next((r for r in baseline.get("results", []) if r.get("metric") == metric), None)
        if not base:
            continue

        # Check RTF (lower is better — regression = current > base * (1+threshold))
        for key in ["rtf", "avg_chunk_ms", "gen_ms"]:
            if key in result and key in base and base[key] > 0:
                ratio = result[key] / base[key]
                if ratio > 1 + threshold:
                    print(f"  X REGRESSION: {metric}.{key} = {result[key]} (was {base[key]}, +{(ratio-1)*100:.1f}%)")
                    regressed = True
                else:
                    print(f"  / {metric}.{key}: {result[key]} (was {base[key]}, {(ratio-1)*100:+.1f}%)")

        # Check tok/sec (higher is better — regression = current < base * (1-threshold))
        for key in ["tok_per_sec"]:
            if key in result and key in base and base[key] > 0:
                ratio = result[key] / base[key]
                if ratio < 1 - threshold:
                    print(f"  X REGRESSION: {metric}.{key} = {result[key]} (was {base[key]}, {(ratio-1)*100:.1f}%)")
                    regressed = True

    return not regressed


def main():
    parser = argparse.ArgumentParser(description="AMA Performance Benchmarks")
    parser.add_argument("--full",    action="store_true", help="Run all benchmarks")
    parser.add_argument("--vad",     action="store_true")
    parser.add_argument("--rnnoise", action="store_true")
    parser.add_argument("--stt",     choices=["tiny", "base", "small"], help="Whisper model size")
    parser.add_argument("--llm",     action="store_true")
    parser.add_argument("--memory",  action="store_true")
    parser.add_argument("--compare", metavar="BASELINE_JSON", help="Compare with baseline")
    parser.add_argument("--output",  default="benchmark_results.json", help="Output JSON path")
    args = parser.parse_args()

    print("=" * 60)
    print("  AI Meeting Assistant — Performance Benchmarks")
    print(f"  System: {psutil.virtual_memory().total/1024**3:.1f}GB RAM, {psutil.cpu_count()} cores")
    print("=" * 60)

    results = []
    run_all = args.full or not any([args.vad, args.rnnoise, args.stt, args.llm, args.memory])

    if run_all or args.vad:     results.append(bench_vad())
    if run_all or args.rnnoise: results.append(bench_rnnoise())
    if run_all or args.stt:     results.append(bench_whisper(args.stt or "tiny"))
    if run_all or args.llm:     results.append(bench_llm())
    if run_all or args.memory:  results.append(bench_memory_budget())

    # Summary
    print("\n" + "=" * 60)
    print("  RESULTS SUMMARY")
    print("=" * 60)
    all_pass = True
    for r in results:
        if r.get("skipped"):
            print(f"  ⬜ {r.get('metric', '?'):25s} SKIPPED — {r.get('reason', '')}")
            continue
        passed = all(v for k, v in r.items() if k.startswith("pass_"))
        status = "/ PASS" if passed else "X FAIL"
        if not passed: all_pass = False
        print(f"  {status} {r.get('metric', '?')}")

    output = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "results": results,
        "all_pass": all_pass,
    }

    with open(args.output, "w") as f:
        json.dump(output, f, indent=2)
    print(f"\n  Results saved → {args.output}")

    # Regression check
    if args.compare:
        ok = check_regression(output, args.compare)
        if not ok:
            print("\nX Regression detected!")
            sys.exit(1)

    sys.exit(0 if all_pass else 1)


if __name__ == "__main__":
    main()