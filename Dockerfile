# syntax=docker/dockerfile:1
# ─────────────────────────────────────────────────────────────────────────────
# AI Meeting Assistant — Multi-stage Dockerfile
#
# Stages
#   builder  – builds all C/C++ shared libs, Rust rlib, TypeScript packages
#   runtime  – minimal image for running tests, benchmarks, and (Phase 8) the GUI
#
# Quick start
#   docker compose up test          # run unit test suite (no models needed)
#   docker compose up bench         # run performance benchmark
#   docker compose up app           # launch Tauri GUI (needs DISPLAY on host)
#
# Build only:
#   docker build --target runtime -t ama .
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: builder ──────────────────────────────────────────────────────────
FROM ubuntu:24.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive \
    TZ=UTC

# System build tools + Tauri + webkit2gtk build deps
RUN apt-get update && apt-get install -y --no-install-recommends \
        # C/C++ toolchain
        build-essential gcc g++ make \
        cmake pkg-config \
        autoconf automake libtool \
        # Scripting + fetching
        curl ca-certificates git \
        # Python (for optional --test mode in build_native.sh)
        python3 python3-numpy \
        # Tauri build-time requirements
        libwebkit2gtk-4.1-dev \
        libssl-dev \
        libgtk-3-dev \
        libglib2.0-dev \
        libayatana-appindicator3-dev \
        librsvg2-dev \
        libsoup-3.0-dev \
        libjavascriptcoregtk-4.1-dev \
    && rm -rf /var/lib/apt/lists/*

# Install Rust stable (minimal profile)
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
    | sh -s -- -y --default-toolchain stable --profile minimal \
    && rm -rf /root/.rustup/toolchains/stable-*/share/doc
ENV PATH="/root/.cargo/bin:${PATH}"

# Install Node.js 20 LTS + pnpm 10
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && npm install -g pnpm@10 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# ── Copy native source (largest layer — put first for cache hits) ──────────────
COPY native/ native/

# build_native.sh uses `dirname BASH_SOURCE[0]/..` to locate REPO_ROOT.
# It must live in scripts/ so that REPO_ROOT resolves to /app (one level up).
COPY build_native.sh scripts/build_native.sh
COPY scripts/ scripts/

# Build all native shared libraries.
# cmake build caches are bind-mounted so rebuilt layers reuse previous cmake output.
# NOTE: -march=native inside Docker on Linux uses host CPU features, which is
# correct for same-architecture images (amd64 host → amd64 container).
RUN --mount=type=cache,target=/app/native/whisper/build,sharing=locked \
    --mount=type=cache,target=/app/native/llama/build,sharing=locked \
    bash scripts/build_native.sh 2>&1 | tee /build_native.log \
    && echo "" \
    && echo "=== Native libs in dist/ ===" \
    && ls -lh dist/*.so

# ── Rust workspace ─────────────────────────────────────────────────────────────
COPY Cargo.toml Cargo.lock ./
COPY app/ app/

# Build rlib (no tauri-integration → no binary link → no webkit2gtk at link time)
RUN --mount=type=cache,target=/root/.cargo/registry \
    --mount=type=cache,target=/root/.cargo/git \
    --mount=type=cache,target=/app/target \
    cargo build --release 2>&1

# Build the Tauri desktop binary (requires webkit2gtk headers — already installed above).
# Embeds app/desktop/dist/ frontend at compile time via tauri::generate_context!().
# Copies the binary OUT of the cache mount so the runtime stage can COPY it.
RUN --mount=type=cache,target=/root/.cargo/registry \
    --mount=type=cache,target=/root/.cargo/git \
    --mount=type=cache,target=/app/target \
    cargo build --release \
        --features tauri-integration \
        --bin ama-desktop \
    && cp target/release/ama-desktop /app/ama-desktop

# ── TypeScript / pnpm workspace ────────────────────────────────────────────────
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/ packages/

RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile \
    && pnpm --filter core-ts run typecheck


# ── Stage 2: runtime ──────────────────────────────────────────────────────────
FROM ubuntu:24.04 AS runtime

ENV DEBIAN_FRONTEND=noninteractive \
    TZ=UTC

RUN apt-get update && apt-get install -y --no-install-recommends \
        # Python runtime + packages needed by tests and tools
        python3 \
        python3-numpy \
        python3-psutil \
        python3-pytest \
        # Runtime shared-lib dependencies
        libgomp1 \
        libstdc++6 \
        # Tauri GUI runtime (webkit2gtk, GTK)
        libwebkit2gtk-4.1-0 \
        libgtk-3-0 \
        libglib2.0-0 \
        libayatana-appindicator3-1 \
        librsvg2-2 \
        # Virtual framebuffer for headless GUI testing
        xvfb \
        x11-utils \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy built native libs from builder (includes symlink chains like .so → .so.1 → .so.1.8.4)
COPY --from=builder /app/dist/ /app/dist/

# Copy the Tauri GUI binary (built with --features tauri-integration)
COPY --from=builder /app/ama-desktop /app/ama-desktop

# Copy source needed for tests and tools (models are volume-mounted, not baked in)
COPY tests/ tests/
COPY tools/ tools/
COPY packages/ packages/
COPY scripts/ scripts/

# Expose native libs to the dynamic linker
ENV LD_LIBRARY_PATH=/app/dist

# Verify all four core libs load at image build time — fails fast if a .so is missing
RUN python3 - <<'EOF'
import ctypes, sys
libs = ["libvad.so", "librnnoise.so", "libwhisper.so", "libllama.so"]
failed = False
for lib in libs:
    try:
        ctypes.CDLL(f"/app/dist/{lib}")
        print(f"  OK  {lib}")
    except OSError as e:
        print(f"  FAIL  {lib}: {e}", file=sys.stderr)
        failed = True
if failed:
    sys.exit(1)
print("All native libs verified.")
EOF

# Models are large (75 MB STT + 469 MB LLM) — mount as a volume, not baked in.
# Default CMD: run unit tests (no model files required).
CMD ["python3", "-m", "pytest", "tests/unit/", "-v", "--tb=short"]
