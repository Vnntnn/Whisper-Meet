#!/usr/bin/env bash
# scripts/build_rnnoise.sh — Build librnnoise.so from xiph/rnnoise submodule.
#
# Weights prerequisite (CONSTRAINT-08 / RULE-C4):
#   native/rnnoise/src/rnnoise_data.c must exist and come from
#   werman/noise-suppression-for-voice. Never download from media.xiph.org.
#
# Usage:
#   ./scripts/build_rnnoise.sh [--clean]
#
# Output: dist/librnnoise.so

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RNNOISE_SRC="$REPO_ROOT/native/rnnoise/src"
RNNOISE_INC="$REPO_ROOT/native/rnnoise/include"
RNNOISE_ROOT="$REPO_ROOT/native/rnnoise"
DIST="$REPO_ROOT/dist"
OUT="$DIST/librnnoise.so"

# ── pre-flight checks ────────────────────────────────────────────────────────

WEIGHTS="$RNNOISE_SRC/rnnoise_data.c"
if [[ ! -f "$WEIGHTS" ]]; then
    echo "ERROR: $WEIGHTS not found."
    echo "  Run: git clone --depth=1 https://github.com/werman/noise-suppression-for-voice.git /tmp/nsv"
    echo "       cp /tmp/nsv/external/rnnoise/src/rnnoise_data_little.c native/rnnoise/src/rnnoise_data.c"
    echo "       cp /tmp/nsv/external/rnnoise/include/rnnoise_data.h native/rnnoise/include/"
    exit 1
fi

LINE_COUNT=$(wc -l < "$WEIGHTS")
if [[ "$LINE_COUNT" -lt 100000 ]]; then
    echo "ERROR: $WEIGHTS has only $LINE_COUNT lines (expected ≥ 100,000)."
    echo "  Wrong file was copied. Re-fetch from werman/noise-suppression-for-voice."
    exit 1
fi
echo "  weights OK: $LINE_COUNT lines"

# ── optional clean ───────────────────────────────────────────────────────────

if [[ "${1:-}" == "--clean" ]]; then
    rm -f "$OUT"
    echo "  cleaned $OUT"
fi

mkdir -p "$DIST"

# ── compile ──────────────────────────────────────────────────────────────────

echo "  building $OUT ..."
gcc -O2 -march=native -shared -fPIC -DRNNOISE_BUILD \
    -I "$RNNOISE_ROOT" \
    -I "$RNNOISE_INC" \
    -I "$RNNOISE_SRC" \
    -o "$OUT" \
    "$RNNOISE_SRC/denoise.c" \
    "$RNNOISE_SRC/rnn.c" \
    "$RNNOISE_SRC/nnet.c" \
    "$RNNOISE_SRC/nnet_default.c" \
    "$RNNOISE_SRC/pitch.c" \
    "$RNNOISE_SRC/celt_lpc.c" \
    "$RNNOISE_SRC/kiss_fft.c" \
    "$RNNOISE_SRC/rnnoise_tables.c" \
    "$RNNOISE_SRC/parse_lpcnet_weights.c" \
    "$RNNOISE_SRC/rnnoise_data.c" \
    "$RNNOISE_SRC/x86/x86cpu.c" \
    "$RNNOISE_SRC/x86/x86_dnn_map.c" \
    -lm

# ── verify ───────────────────────────────────────────────────────────────────

SIZE=$(stat -c%s "$OUT")
SIZE_KB=$(( SIZE / 1024 ))
if [[ "$SIZE_KB" -gt 3072 ]]; then
    echo "ERROR: $OUT is ${SIZE_KB}KB — exceeds 3MB limit."
    exit 1
fi

MISSING=()
for SYM in rnnoise_create rnnoise_destroy rnnoise_process_frame \
           rnnoise_get_frame_size rnnoise_model_from_filename rnnoise_model_free; do
    if ! nm -D "$OUT" | grep -q " T $SYM"; then
        MISSING+=("$SYM")
    fi
done
if [[ ${#MISSING[@]} -gt 0 ]]; then
    echo "ERROR: missing symbols: ${MISSING[*]}"
    exit 1
fi

echo "  OK: ${SIZE_KB}KB, all 6 symbols verified"
echo "  dist/librnnoise.so ready"
