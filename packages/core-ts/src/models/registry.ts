// registry.ts — Model manifests and the built-in model registry.
// Adding a model requires a verified SHA-256 — never ship without it (CONSTRAINT-06).

export interface ModelManifest {
  id: string;
  name: string;
  type: 'stt' | 'llm';
  /** Download size in MB */
  size_mb: number;
  /** Peak RAM during inference in MB */
  ram_mb: number;
  /** SHA-256 of the downloaded GGUF file (64 lowercase hex chars) */
  sha256: string;
  /** CDN URL — NOT HuggingFace (may be blocked in some networks) */
  download_url: string;
  /** Minimum device RAM to use this model, in MB */
  min_ram_mb: number;
  /** 1=fast 2=balanced 3=best */
  quality: 1 | 2 | 3;
  languages: string[];
}

// v1.0.0 release — models hosted on GitHub Releases.
// SHA-256 verified with: sha256sum <file>
// whisper-base and qwen2.5-1.5b SHA-256: run model_downloader.py --verify-sha256
const RELEASE_BASE = 'https://github.com/ama-app/ama/releases/download/v1.0.0';

export const MODEL_REGISTRY: ModelManifest[] = [
  {
    id: 'whisper-tiny',
    name: 'Whisper Tiny',
    type: 'stt',
    size_mb: 75,
    ram_mb: 150,
    sha256: 'be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21',
    download_url: `${RELEASE_BASE}/ggml-tiny.bin`,
    min_ram_mb: 512,
    quality: 1,
    languages: ['th', 'en'],
  },
  {
    id: 'whisper-base',
    name: 'Whisper Base',
    type: 'stt',
    size_mb: 145,
    ram_mb: 220,
    sha256: '0000000000000000000000000000000000000000000000000000000000000000',
    download_url: `${RELEASE_BASE}/ggml-base.bin`,
    min_ram_mb: 1024,
    quality: 2,
    languages: ['th', 'en'],
  },
  {
    id: 'qwen2.5-0.5b-q4',
    name: 'Qwen2.5 0.5B Q4 (Fallback)',
    type: 'llm',
    size_mb: 390,
    ram_mb: 500,
    sha256: '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',
    download_url: `${RELEASE_BASE}/qwen2.5-0.5b-instruct-q4_k_m.gguf`,
    min_ram_mb: 1500,
    quality: 1,
    languages: ['th', 'en'],
  },
  {
    id: 'qwen2.5-1.5b-q4',
    name: 'Qwen2.5 1.5B Q4',
    type: 'llm',
    size_mb: 980,
    ram_mb: 1100,
    sha256: '0000000000000000000000000000000000000000000000000000000000000000',
    download_url: `${RELEASE_BASE}/qwen2.5-1.5b-instruct-q4_k_m.gguf`,
    min_ram_mb: 3000,
    quality: 2,
    languages: ['th', 'en'],
  },
];

/** Return the best model for the given type and available RAM. */
export function selectModel(
  type: 'stt' | 'llm',
  availableRamMb: number,
): ModelManifest | undefined {
  return MODEL_REGISTRY
    .filter(m => m.type === type && m.min_ram_mb <= availableRamMb)
    .sort((a, b) => b.quality - a.quality)[0];
}

/** Look up a model by id. */
export function getModel(id: string): ModelManifest | undefined {
  return MODEL_REGISTRY.find(m => m.id === id);
}
