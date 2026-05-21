// speaker.ts — Online speaker diarization with running-average ECAPA embeddings
// (opt-spec §4.4).
//
// Three-zone decision:
//   sim >= 0.82 + confirmed   → same speaker, update embedding (EMA α=0.1)
//   sim <  0.60               → new speaker
//   otherwise                 → 'unknown' (UI should prompt user to confirm)
//
// "Confirmed" = at least MIN_SAMPLES_CONFIRM frames seen — prevents drifting
// the centroid from a single noisy embedding.

export interface Speaker {
  id: string;
  embedding: Float32Array;
  sample_count: number;
}

export interface SpeakerAssignment {
  speakerId: string;
  confidence: number;
}

export interface SpeakerStore {
  list(): Speaker[];
  create(embedding: Float32Array): string;
  /** Replace the speaker's embedding (EMA-updated value supplied by caller). */
  updateEmbedding(speakerId: string, embedding: Float32Array): void;
  /** Read current embedding — used by emaUpdate before writing back. */
  getEmbedding(speakerId: string): Float32Array | undefined;
}

export const SIMILARITY_SAME = 0.82;
export const SIMILARITY_NEW = 0.6;
export const MIN_SAMPLES_CONFIRM = 5;
export const EMA_ALPHA = 0.1;
export const UNKNOWN_SPEAKER = 'unknown';

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}

/** Exponential moving average: out = existing * (1-α) + next * α */
export function emaUpdate(
  existing: Float32Array,
  next: Float32Array,
  alpha: number = EMA_ALPHA,
): Float32Array {
  const out = new Float32Array(existing.length);
  for (let i = 0; i < existing.length; i++) {
    out[i] = existing[i] * (1 - alpha) + next[i] * alpha;
  }
  return out;
}

export function assignSpeaker(
  embedding: Float32Array,
  store: SpeakerStore,
): SpeakerAssignment {
  const speakers = store.list();
  if (speakers.length === 0) {
    return { speakerId: store.create(embedding), confidence: 1.0 };
  }

  const sims = speakers
    .map((s) => ({
      id: s.id,
      sim: cosineSimilarity(embedding, s.embedding),
      confirmed: s.sample_count >= MIN_SAMPLES_CONFIRM,
    }))
    .sort((a, b) => b.sim - a.sim);

  const best = sims[0];

  if (best.sim >= SIMILARITY_SAME && best.confirmed) {
    const existing = store.getEmbedding(best.id);
    if (existing) {
      store.updateEmbedding(best.id, emaUpdate(existing, embedding));
    }
    return { speakerId: best.id, confidence: best.sim };
  }

  if (best.sim < SIMILARITY_NEW) {
    return { speakerId: store.create(embedding), confidence: 1.0 };
  }

  return { speakerId: UNKNOWN_SPEAKER, confidence: best.sim };
}

// ── In-memory store reference implementation ────────────────────────────────

export class InMemorySpeakerStore implements SpeakerStore {
  private speakers: Speaker[] = [];
  private counter = 0;

  list(): Speaker[] {
    return this.speakers;
  }

  create(embedding: Float32Array): string {
    const id = `spk-${++this.counter}`;
    this.speakers.push({ id, embedding: new Float32Array(embedding), sample_count: 1 });
    return id;
  }

  updateEmbedding(speakerId: string, embedding: Float32Array): void {
    const s = this.speakers.find((x) => x.id === speakerId);
    if (!s) return;
    s.embedding = embedding;
    s.sample_count += 1;
  }

  getEmbedding(speakerId: string): Float32Array | undefined {
    return this.speakers.find((x) => x.id === speakerId)?.embedding;
  }
}
