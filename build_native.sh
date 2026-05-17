#!/usr/bin/env bash
# scripts/build_native.sh
# Build all C/C++ shared libraries for the current host platform
# Usage: ./scripts/build_native.sh [--test] [--clean]
# --test: also run unit tests after build
# --clean: remove build artifacts before building

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$REPO_ROOT/dist"
NATIVE="$REPO_ROOT/native"
LOG="$REPO_ROOT/build_native.log"

# Colors
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

info()  { echo -e "${GREEN}[build]${NC} $*"; }
warn()  { echo -e "${YELLOW}[warn]${NC}  $*"; }
error() { echo -e "${RED}[error]${NC} $*" >&2; }
die()   { error "$*"; exit 1; }

RUN_TESTS=false
CLEAN=false
for arg in "$@"; do
  [[ "$arg" == "--test"  ]] && RUN_TESTS=true
  [[ "$arg" == "--clean" ]] && CLEAN=true
done

info "AI Meeting Assistant — Native Library Builder"
info "Host: $(uname -s) $(uname -m)"
info "Output: $DIST"

# ── Detect platform ────────────────────────────────────────────────────────────
PLATFORM=$(uname -s | tr '[:upper:]' '[:lower:]')
ARCH=$(uname -m)

# ── Prerequisites check ────────────────────────────────────────────────────────
info "Checking prerequisites..."
command -v gcc   >/dev/null || die "gcc not found. Install build-essential or Xcode CLI tools."
command -v cmake >/dev/null || die "cmake not found (need >= 3.28)."
command -v make  >/dev/null || die "make not found."

CMAKE_VERSION=$(cmake --version | head -1 | grep -oP '\d+\.\d+')
MAJOR="${CMAKE_VERSION%%.*}"; MINOR="${CMAKE_VERSION##*.}"
[[ "$MAJOR" -gt 3 || ("$MAJOR" -eq 3 && "$MINOR" -ge 28) ]] || \
  die "cmake >= 3.28 required, found $CMAKE_VERSION"

# ── Prepare dist dir ───────────────────────────────────────────────────────────
mkdir -p "$DIST"
[[ "$CLEAN" == true ]] && { rm -rf "$DIST"/* "$NATIVE"/whisper/build "$NATIVE"/llama/build; }

# ── Step 1: libvad.so ──────────────────────────────────────────────────────────
info "Building libvad.so..."
VAD_SRC="$NATIVE/vad/vad.c"
[[ -f "$VAD_SRC" ]] || die "vad.c not found at $VAD_SRC"

gcc -O2 -march=native -shared -fPIC -Wall -Wextra \
    -o "$DIST/libvad.so" "$VAD_SRC" -lm \
    2>> "$LOG" || die "libvad.so build failed. See $LOG"

SIZE=$(ls -lh "$DIST/libvad.so" | awk '{print $5}')
info "  libvad.so — $SIZE ✅"

# Verify symbols
REQUIRED_VAD_SYMS="vad_create vad_process vad_destroy vad_reset vad_speech_ratio vad_noise_floor"
for sym in $REQUIRED_VAD_SYMS; do
  nm -D "$DIST/libvad.so" | grep -q " T $sym" || die "Missing symbol: $sym in libvad.so"
done
info "  Symbols verified ✅"

# ── Step 2: librnnoise.so ──────────────────────────────────────────────────────
info "Building librnnoise.so..."

RNNOISE_DATA="$NATIVE/rnnoise/src/rnnoise_data.c"
if [[ ! -f "$RNNOISE_DATA" ]]; then
  warn "rnnoise_data.c not found. Fetching from werman/noise-suppression-for-voice..."
  TMP_NSV=$(mktemp -d)
  git clone --depth=1 \
    https://github.com/werman/noise-suppression-for-voice.git "$TMP_NSV/nsv" \
    2>> "$LOG" || die "Failed to clone noise-suppression-for-voice"
  cp "$TMP_NSV/nsv/external/rnnoise/src/rnnoise_data_little.c" "$RNNOISE_DATA"
  cp "$TMP_NSV/nsv/external/rnnoise/include/rnnoise_data.h" \
     "$NATIVE/rnnoise/include/rnnoise_data.h"
  rm -rf "$TMP_NSV"
  info "  rnnoise_data.c fetched ✅"
fi

# Generate config.h if not present
if [[ ! -f "$NATIVE/rnnoise/config.h" ]]; then
  cd "$NATIVE/rnnoise"
  autoreconf -fi 2>> "$LOG" || die "autoreconf failed for rnnoise"
  ./configure --disable-examples --disable-doc 2>> "$LOG" || die "rnnoise configure failed"
  cd "$REPO_ROOT"
fi

# Build
RNNOISE_SRCS=(
  "$NATIVE/rnnoise/src/denoise.c"
  "$NATIVE/rnnoise/src/rnn.c"
  "$NATIVE/rnnoise/src/nnet.c"
  "$NATIVE/rnnoise/src/nnet_default.c"
  "$NATIVE/rnnoise/src/pitch.c"
  "$NATIVE/rnnoise/src/celt_lpc.c"
  "$NATIVE/rnnoise/src/kiss_fft.c"
  "$NATIVE/rnnoise/src/rnnoise_tables.c"
  "$NATIVE/rnnoise/src/parse_lpcnet_weights.c"
  "$NATIVE/rnnoise/src/rnnoise_data.c"
)
# Add x86 SIMD if available
[[ -f "$NATIVE/rnnoise/src/x86/x86cpu.c" ]] && \
  RNNOISE_SRCS+=("$NATIVE/rnnoise/src/x86/x86cpu.c" "$NATIVE/rnnoise/src/x86/x86_dnn_map.c")

gcc -O2 -march=native -shared -fPIC -DRNNOISE_BUILD \
    -I"$NATIVE/rnnoise" \
    -I"$NATIVE/rnnoise/include" \
    -I"$NATIVE/rnnoise/src" \
    -o "$DIST/librnnoise.so" \
    "${RNNOISE_SRCS[@]}" -lm \
    2>> "$LOG" || die "librnnoise.so build failed. See $LOG"

SIZE=$(ls -lh "$DIST/librnnoise.so" | awk '{print $5}')
info "  librnnoise.so — $SIZE ✅"

# ── Step 3: libwhisper.so ──────────────────────────────────────────────────────
info "Building libwhisper.so (whisper.cpp)..."
WHISPER_DIR="$NATIVE/whisper"
[[ -d "$WHISPER_DIR/src" ]] || die "whisper.cpp submodule not initialized. Run: git submodule update --init"

CMAKE_WHISPER_EXTRA=""
if [[ "$PLATFORM" == "darwin" ]]; then
  CMAKE_WHISPER_EXTRA="-DGGML_METAL=ON"
elif command -v vulkaninfo >/dev/null 2>&1; then
  CMAKE_WHISPER_EXTRA="-DGGML_VULKAN=ON"
fi

cmake -B "$WHISPER_DIR/build" \
  -DBUILD_SHARED_LIBS=ON \
  -DWHISPER_BUILD_TESTS=OFF \
  -DWHISPER_BUILD_EXAMPLES=OFF \
  -DCMAKE_BUILD_TYPE=Release \
  $CMAKE_WHISPER_EXTRA \
  -S "$WHISPER_DIR" \
  2>> "$LOG" || die "whisper.cpp cmake configure failed. See $LOG"

cmake --build "$WHISPER_DIR/build" \
  --config Release -j"$(nproc 2>/dev/null || sysctl -n hw.ncpu)" \
  2>> "$LOG" || die "whisper.cpp build failed. See $LOG"

# Copy all .so files
cp -P "$WHISPER_DIR/build/src/libwhisper.so"* "$DIST/"
cp -P "$WHISPER_DIR/build/ggml/src/libggml"*.so* "$DIST/"
info "  libwhisper.so + libggml*.so ✅"

# ── Step 4: libllama.so ────────────────────────────────────────────────────────
info "Building libllama.so (llama.cpp)..."
LLAMA_DIR="$NATIVE/llama"
[[ -d "$LLAMA_DIR/include" ]] || die "llama.cpp submodule not initialized. Run: git submodule update --init"

CMAKE_LLAMA_EXTRA=""
if [[ "$PLATFORM" == "darwin" ]]; then
  CMAKE_LLAMA_EXTRA="-DGGML_METAL=ON"
fi

cmake -B "$LLAMA_DIR/build" \
  -DBUILD_SHARED_LIBS=ON \
  -DLLAMA_BUILD_TESTS=OFF \
  -DLLAMA_BUILD_EXAMPLES=OFF \
  -DLLAMA_BUILD_SERVER=OFF \
  -DCMAKE_BUILD_TYPE=Release \
  $CMAKE_LLAMA_EXTRA \
  -S "$LLAMA_DIR" \
  2>> "$LOG" || die "llama.cpp cmake configure failed. See $LOG"

cmake --build "$LLAMA_DIR/build" \
  --config Release -j"$(nproc 2>/dev/null || sysctl -n hw.ncpu)" \
  --target llama \
  2>> "$LOG" || die "llama.cpp build failed. See $LOG"

cp -P "$LLAMA_DIR/build/bin/libllama.so"* "$DIST/" 2>/dev/null || \
cp -P "$LLAMA_DIR/build/libllama.so"* "$DIST/"

# llama.cpp uses a newer ggml than whisper.cpp — overwrite whisper's ggml with
# llama's so that libllama.so can resolve all its symbols at runtime.
for _f in \
    "$LLAMA_DIR/build/ggml/src/libggml"*.so* \
    "$LLAMA_DIR/build/bin/libggml"*.so*; do
  [[ -e "$_f" ]] && cp -P "$_f" "$DIST/" 2>/dev/null || true
done
info "  libllama.so + ggml libs (llama version) ✅"

# ── Summary ────────────────────────────────────────────────────────────────────
info ""
info "=== Build Complete ==="
ls -lh "$DIST"/*.so 2>/dev/null || ls -lh "$DIST"/*.dylib 2>/dev/null

# ── Optional: Run tests ────────────────────────────────────────────────────────
if [[ "$RUN_TESTS" == true ]]; then
  info ""
  info "Running unit tests (stub mode — no models required)..."
  python -m pytest "$REPO_ROOT/tests/unit/" -v --tb=short \
    -m "not requires_model" \
    2>&1 | tee -a "$LOG"
fi

info ""
info "✅ All native libraries built successfully"
info "   Output directory: $DIST"
info "   Log: $LOG"