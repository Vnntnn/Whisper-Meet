#!/usr/bin/env python3
"""
tools/model_downloader.py
==========================
Download, verify, and manage GGUF models for AI Meeting Assistant.

Usage:
  python tools/model_downloader.py --stt tiny --llm qwen2.5-1.5b-q4 --verify-sha256
  python tools/model_downloader.py --list
  python tools/model_downloader.py --all
  python tools/model_downloader.py --delete whisper-tiny

Models are saved to: dist/models/stt/ and dist/models/llm/
"""

import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import URLError

# ── Model Registry ─────────────────────────────────────────────────────────────
# SHA-256 must be verified before production use.
# Update download_url to your CDN after uploading models.
# HuggingFace URLs provided as reference — host your own for reliability.

MODEL_REGISTRY = {
    # STT Models
    "whisper-tiny": {
        "type": "stt",
        "name": "Whisper Tiny",
        "filename": "ggml-tiny.bin",
        "size_mb": 75,
        "ram_mb": 150,
        "quality": 1,
        "languages": ["th", "en"],
        "min_ram_mb": 512,
        "sha256": "bd577a113a864445d4c299885e0cb97d4ba92b5f",  # Update with real sha256
        "download_url": "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin",
        "cdn_url": "",  # TODO: set CDN URL before production
    },
    "whisper-base": {
        "type": "stt",
        "name": "Whisper Base",
        "filename": "ggml-base.bin",
        "size_mb": 145,
        "ram_mb": 220,
        "quality": 2,
        "languages": ["th", "en"],
        "min_ram_mb": 1024,
        "sha256": "465707469ff3a37a2b9b8d8f89f2f99de7299dac",  # Update with real sha256
        "download_url": "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
        "cdn_url": "",
    },
    "whisper-small": {
        "type": "stt",
        "name": "Whisper Small",
        "filename": "ggml-small.bin",
        "size_mb": 466,
        "ram_mb": 600,
        "quality": 3,
        "languages": ["th", "en"],
        "min_ram_mb": 2048,
        "sha256": "",  # TODO: fill in
        "download_url": "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin",
        "cdn_url": "",
    },
    # LLM Models
    "qwen2.5-1.5b-q4": {
        "type": "llm",
        "name": "Qwen2.5 1.5B (Q4_K_M)",
        "filename": "qwen2.5-1.5b-instruct-q4_k_m.gguf",
        "size_mb": 980,
        "ram_mb": 1100,
        "quality": 2,
        "languages": ["th", "en"],
        "min_ram_mb": 3072,
        "sha256": "",  # TODO: fill in
        "download_url": "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
        "cdn_url": "",
        "prompt_format": "chatml",
    },
    "qwen2.5-0.5b-q4": {
        "type": "llm",
        "name": "Qwen2.5 0.5B (Q4_K_M) — Low RAM Fallback",
        "filename": "qwen2.5-0.5b-instruct-q4_k_m.gguf",
        "size_mb": 390,
        "ram_mb": 500,
        "quality": 1,
        "languages": ["th", "en"],
        "min_ram_mb": 1536,
        "sha256": "",  # TODO: fill in
        "download_url": "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf",
        "cdn_url": "",
        "prompt_format": "chatml",
    },
}

# ── Paths ──────────────────────────────────────────────────────────────────────

REPO_ROOT  = Path(__file__).parent.parent
MODELS_DIR = REPO_ROOT / "dist" / "models"
STT_DIR    = MODELS_DIR / "stt"
LLM_DIR    = MODELS_DIR / "llm"

# ── Download ───────────────────────────────────────────────────────────────────

def download_file(url: str, dest: Path, expected_sha256: str = "", verify: bool = True) -> bool:
    """Download file with progress bar and optional SHA-256 verification."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(".tmp")

    print(f"  URL: {url}")
    print(f"  → {dest}")

    try:
        req = Request(url, headers={"User-Agent": "ama-model-downloader/1.0"})
        with urlopen(req, timeout=60) as response:
            total = int(response.headers.get("Content-Length", 0))
            downloaded = 0
            chunk_size = 1024 * 1024  # 1MB chunks
            hasher = hashlib.sha256()
            start = time.time()

            with open(tmp, "wb") as f:
                while True:
                    chunk = response.read(chunk_size)
                    if not chunk:
                        break
                    f.write(chunk)
                    hasher.update(chunk)
                    downloaded += len(chunk)

                    if total > 0:
                        pct = downloaded / total * 100
                        speed = downloaded / (time.time() - start) / 1024 / 1024
                        bar = "█" * int(pct / 5) + "░" * (20 - int(pct / 5))
                        print(f"\r  [{bar}] {pct:.1f}% — {speed:.1f} MB/s", end="", flush=True)

    except URLError as e:
        print(f"\n  X Download failed: {e}")
        tmp.unlink(missing_ok=True)
        return False

    print()  # newline after progress bar

    # SHA-256 verification
    actual_sha256 = hasher.hexdigest()
    if verify and expected_sha256:
        if actual_sha256.lower() != expected_sha256.lower():
            print(f"  X SHA-256 mismatch!")
            print(f"     Expected: {expected_sha256}")
            print(f"     Actual:   {actual_sha256}")
            tmp.unlink(missing_ok=True)
            return False
        print(f"  / SHA-256 verified: {actual_sha256[:16]}...")
    elif not expected_sha256:
        print(f"  !!  SHA-256 not in registry. Actual: {actual_sha256}")
        print(f"     Add this to MODEL_REGISTRY[model_id]['sha256'] before production!")

    tmp.rename(dest)
    size_mb = dest.stat().st_size / 1024 / 1024
    print(f"  / Downloaded: {size_mb:.1f} MB")
    return True


def get_model_path(model_id: str) -> Path:
    manifest = MODEL_REGISTRY[model_id]
    subdir = STT_DIR if manifest["type"] == "stt" else LLM_DIR
    return subdir / manifest["filename"]


def is_downloaded(model_id: str) -> bool:
    return get_model_path(model_id).exists()


def download_model(model_id: str, verify_sha256: bool = True) -> bool:
    if model_id not in MODEL_REGISTRY:
        print(f"X Unknown model: {model_id}")
        print(f"   Available: {', '.join(MODEL_REGISTRY.keys())}")
        return False

    manifest = MODEL_REGISTRY[model_id]
    dest = get_model_path(model_id)

    if dest.exists():
        print(f"/ Already downloaded: {manifest['name']} ({dest})")
        return True

    print(f"\nDownloading: {manifest['name']}")
    print(f"   Size: ~{manifest['size_mb']} MB")
    print(f"   RAM needed: ~{manifest['ram_mb']} MB during inference")

    # Try CDN first, fall back to HuggingFace
    url = manifest.get("cdn_url") or manifest["download_url"]
    if not url:
        print(f"X No download URL configured for {model_id}")
        return False

    return download_file(
        url=url,
        dest=dest,
        expected_sha256=manifest.get("sha256", ""),
        verify=verify_sha256,
    )


def verify_model(model_id: str) -> bool:
    """Verify SHA-256 of already-downloaded model."""
    manifest = MODEL_REGISTRY[model_id]
    path = get_model_path(model_id)

    if not path.exists():
        print(f"X Model not found: {path}")
        return False

    expected = manifest.get("sha256", "")
    if not expected:
        print(f"!!  No SHA-256 in registry for {model_id} — cannot verify")
        return True  # Can't verify, assume OK

    print(f"🔍 Verifying {manifest['name']}...")
    hasher = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1024 * 1024):
            hasher.update(chunk)
    actual = hasher.hexdigest()

    if actual.lower() == expected.lower():
        print(f"  / SHA-256 OK: {actual[:16]}...")
        return True
    else:
        print(f"  X SHA-256 MISMATCH — file may be corrupt")
        print(f"     Expected: {expected}")
        print(f"     Actual:   {actual}")
        return False


def list_models():
    """Print all available models with download status."""
    print("\nAvailable Models:")
    print(f"{'ID':30s} {'Type':5s} {'Size':8s} {'RAM':8s} {'Q':3s} {'Status'}")
    print("─" * 75)
    for model_id, m in MODEL_REGISTRY.items():
        status = "/ Downloaded" if is_downloaded(model_id) else "⬜ Not downloaded"
        print(f"{model_id:30s} {m['type']:5s} {m['size_mb']:6d}MB {m['ram_mb']:6d}MB {m['quality']:3d} {status}")
    print()


def delete_model(model_id: str):
    path = get_model_path(model_id)
    if not path.exists():
        print(f"Model not downloaded: {model_id}")
        return
    size_mb = path.stat().st_size / 1024 / 1024
    path.unlink()
    print(f"/ Deleted {model_id} ({size_mb:.0f} MB freed)")


def detect_device_tier() -> str:
    """Detect device memory tier for model recommendations."""
    import psutil
    ram_gb = psutil.virtual_memory().total / 1024**3
    if ram_gb >= 6:   return "high"
    if ram_gb >= 3:   return "mid"
    return "low"


def recommend_models() -> tuple[str, str]:
    """Return recommended (stt_model_id, llm_model_id) for this device."""
    tier = detect_device_tier()
    if tier == "high":
        return ("whisper-base", "qwen2.5-1.5b-q4")
    if tier == "mid":
        return ("whisper-tiny", "qwen2.5-1.5b-q4")
    return ("whisper-tiny", "qwen2.5-0.5b-q4")


# ── CLI ────────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="AMA Model Downloader")
    parser.add_argument("--stt", choices=[k for k, v in MODEL_REGISTRY.items() if v["type"] == "stt"],
                        help="STT model to download")
    parser.add_argument("--llm", choices=[k for k, v in MODEL_REGISTRY.items() if v["type"] == "llm"],
                        help="LLM model to download")
    parser.add_argument("--all", action="store_true", help="Download all models")
    parser.add_argument("--recommended", action="store_true", help="Download recommended models for this device")
    parser.add_argument("--verify-sha256", action="store_true", help="Verify SHA-256 after download")
    parser.add_argument("--list", action="store_true", help="List all models and download status")
    parser.add_argument("--delete", metavar="MODEL_ID", help="Delete a downloaded model")
    parser.add_argument("--check", metavar="MODEL_ID", help="Verify SHA-256 of downloaded model")
    args = parser.parse_args()

    if args.list:
        list_models()
        return

    if args.delete:
        delete_model(args.delete)
        return

    if args.check:
        success = verify_model(args.check)
        sys.exit(0 if success else 1)

    models_to_download = []

    if args.recommended:
        stt_id, llm_id = recommend_models()
        print(f"Recommended for this device: {stt_id} + {llm_id}")
        models_to_download = [stt_id, llm_id]
    elif args.all:
        models_to_download = list(MODEL_REGISTRY.keys())
    else:
        if args.stt: models_to_download.append(args.stt)
        if args.llm: models_to_download.append(args.llm)

    if not models_to_download:
        parser.print_help()
        return

    success_all = True
    for model_id in models_to_download:
        ok = download_model(model_id, verify_sha256=args.verify_sha256)
        if not ok:
            success_all = False

    if success_all:
        print("\n / All models ready")
        list_models()
    else:
        print("\n X Some downloads failed")
        sys.exit(1)


if __name__ == "__main__":
    main()