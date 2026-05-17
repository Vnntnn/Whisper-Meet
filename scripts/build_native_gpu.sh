#!/usr/bin/env bash
# build_native_gpu.sh — Build whisper.cpp and llama.cpp with GPU acceleration.
# Platform dispatch: Metal (macOS/iOS), Vulkan (Linux/Android), DirectML (Windows).
# CONSTRAINT-07: always falls back to CPU-only build if no GPU backend is detected.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/dist"
NPROC=$(nproc 2>/dev/null || sysctl -n hw.logicalcpu 2>/dev/null || echo 4)
OS="$(uname -s)"

mkdir -p "$DIST"

echo "==> build_native_gpu.sh — OS: $OS, jobs: $NPROC"

# ── whisper.cpp ───────────────────────────────────────────────────────────────

build_whisper() {
    echo "--> whisper.cpp: $*"
    cmake -B "$ROOT/native/whisper/build" \
        -DBUILD_SHARED_LIBS=ON \
        -DWHISPER_BUILD_TESTS=OFF \
        -DWHISPER_BUILD_EXAMPLES=OFF \
        -DCMAKE_BUILD_TYPE=Release \
        "$@" \
        "$ROOT/native/whisper"
    cmake --build "$ROOT/native/whisper/build" -j"$NPROC"
    find "$ROOT/native/whisper/build" -name "libwhisper.so*" -o -name "libwhisper.dylib" \
        | xargs -I{} cp -v {} "$DIST/"
}

# ── llama.cpp ─────────────────────────────────────────────────────────────────

build_llama() {
    echo "--> llama.cpp: $*"
    cmake -B "$ROOT/native/llama/build" \
        -DBUILD_SHARED_LIBS=ON \
        -DLLAMA_BUILD_TESTS=OFF \
        -DLLAMA_BUILD_EXAMPLES=OFF \
        -DLLAMA_BUILD_SERVER=OFF \
        -DCMAKE_BUILD_TYPE=Release \
        "$@" \
        "$ROOT/native/llama"
    cmake --build "$ROOT/native/llama/build" -j"$NPROC" --target llama
    find "$ROOT/native/llama/build" -name "libllama.so*" -o -name "libllama.dylib" \
        | xargs -I{} cp -v {} "$DIST/"
}

# ── Vulkan loader detection (Linux) ──────────────────────────────────────────

linux_has_vulkan() {
    ldconfig -p 2>/dev/null | grep -q "libvulkan.so.1" \
        || [ -f /usr/lib/libvulkan.so.1 ] \
        || [ -f /usr/lib/x86_64-linux-gnu/libvulkan.so.1 ] \
        || [ -f /usr/lib/aarch64-linux-gnu/libvulkan.so.1 ]
}

# ── Platform dispatch ─────────────────────────────────────────────────────────

case "$OS" in
    Darwin)
        # Metal is always available on Apple Silicon; -DGGML_METAL=ON enables it.
        echo "--> Metal backend enabled"
        build_whisper -DGGML_METAL=ON
        build_llama   -DGGML_METAL=ON
        ;;

    Linux)
        if linux_has_vulkan; then
            echo "--> Vulkan loader found: enabling GGML_VULKAN"
            build_whisper -DGGML_VULKAN=ON
            build_llama   -DGGML_VULKAN=ON
        else
            echo "--> Vulkan loader not found: CPU-only build (CONSTRAINT-07 fallback)"
            build_whisper
            build_llama
        fi
        ;;

    MINGW*|MSYS*|CYGWIN*)
        # Windows: prefer DirectML, then Vulkan, then CPU.
        if [ -f "C:/Windows/System32/DirectML.dll" ]; then
            echo "--> DirectML.dll found: enabling GGML_DIRECTML"
            build_whisper -DGGML_DIRECTML=ON
            build_llama   -DGGML_DIRECTML=ON
        elif command -v vulkaninfo &>/dev/null; then
            echo "--> Vulkan found: enabling GGML_VULKAN"
            build_whisper -DGGML_VULKAN=ON
            build_llama   -DGGML_VULKAN=ON
        else
            echo "--> No GPU backend found: CPU-only build (CONSTRAINT-07 fallback)"
            build_whisper
            build_llama
        fi
        ;;

    *)
        echo "--> Unknown OS '$OS': CPU-only build (CONSTRAINT-07 fallback)"
        build_whisper
        build_llama
        ;;
esac

echo "==> GPU build complete. Libs in $DIST/"
