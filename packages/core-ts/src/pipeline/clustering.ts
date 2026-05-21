// clustering.ts — TF-IDF vectorization + K-Means clustering for transcript segments.
// seed=42 for reproducibility. No external dependencies.

import { tokenize } from './keywords.js';

// ── TF-IDF ───────────────────────────────────────────────────────────────────

function tfidfVectorize(docs: string[]): number[][] {
  const tokenized = docs.map(tokenize);
  const vocab = new Map<string, number>();
  for (const tokens of tokenized) {
    for (const t of tokens) {
      if (!vocab.has(t)) vocab.set(t, vocab.size);
    }
  }

  const V = vocab.size;
  const n = docs.length;
  if (V === 0) return docs.map(() => []);

  const tf = tokenized.map(tokens => {
    const vec = new Array<number>(V).fill(0);
    for (const t of tokens) vec[vocab.get(t)!]++;
    const len = tokens.length || 1;
    return vec.map(v => v / len);
  });

  const idf = new Array<number>(V).fill(0);
  for (let j = 0; j < V; j++) {
    const df = tf.reduce((acc, row) => acc + (row[j] > 0 ? 1 : 0), 0);
    idf[j] = Math.log(n / (1 + df));
  }

  return tf.map(row => row.map((v, j) => v * idf[j]));
}

// ── Vector math ───────────────────────────────────────────────────────────────

function norm(v: number[]): number {
  return Math.sqrt(v.reduce((s, x) => s + x * x, 0));
}

function cosineSim(a: number[], b: number[]): number {
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 0;
  return a.reduce((s, v, i) => s + v * b[i], 0) / (na * nb);
}

// ── Seeded LCG random number generator ───────────────────────────────────────

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// ── K-Means ───────────────────────────────────────────────────────────────────

function kMeans(
  vectors: number[][],
  k: number,
  maxIter: number,
  seed: number,
): number[] {
  const n = vectors.length;
  const V = vectors[0]?.length ?? 0;
  const rng = seededRng(seed);

  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const centroids = order.slice(0, k).map(i => [...vectors[i]]);

  let assignments = new Array<number>(n).fill(0);

  for (let iter = 0; iter < maxIter; iter++) {
    const next = vectors.map(v => {
      let best = 0;
      let bestSim = -Infinity;
      for (let ki = 0; ki < k; ki++) {
        const sim = cosineSim(v, centroids[ki]);
        if (sim > bestSim) { bestSim = sim; best = ki; }
      }
      return best;
    });

    if (next.every((a, i) => a === assignments[i])) break;
    assignments = next;

    for (let ki = 0; ki < k; ki++) {
      const members = vectors.filter((_, i) => assignments[i] === ki);
      if (members.length === 0) continue;
      const c = new Array<number>(V).fill(0);
      for (const v of members) v.forEach((x, j) => { c[j] += x; });
      centroids[ki] = c.map(x => x / members.length);
    }
  }

  return assignments;
}

// ── Short-segment filtering (opt-spec §2.3) ──────────────────────────────────

const MIN_SEGMENT_TOKENS = 10;

/**
 * Cluster transcript segments into k groups.
 *
 * Coherence rule: segments with fewer than MIN_SEGMENT_TOKENS tokens are
 * excluded from the K-Means run and post-assigned to the cluster of their
 * nearest long-segment neighbor (cosine TF-IDF). Short segments are common
 * (acknowledgements, single-word interjections) and pollute centroids.
 */
export function clusterSegments(segments: string[], k = 4): number[] {
  if (segments.length === 0) return [];

  // Identify segments long enough to drive cluster centroids.
  const longIdx: number[] = [];
  for (let i = 0; i < segments.length; i++) {
    if (tokenize(segments[i]).length >= MIN_SEGMENT_TOKENS) longIdx.push(i);
  }

  // If too few long segments, fall back to round-robin.
  if (longIdx.length === 0) {
    const actualK = Math.min(k, segments.length);
    return segments.map((_, i) => i % Math.max(1, actualK));
  }

  // Clamp k against the number of long segments — never cluster more than we have.
  const actualK = Math.min(k, longIdx.length);

  const vectors = tfidfVectorize(segments);
  if (vectors[0]?.length === 0) {
    return segments.map((_, i) => i % Math.max(1, actualK));
  }

  const longVectors = longIdx.map(i => vectors[i]);
  const longAssignments = kMeans(longVectors, actualK, 20, 42);

  // Build full assignment array — long segments get their cluster, short
  // segments inherit from their nearest long-segment neighbor.
  const full = new Array<number>(segments.length).fill(0);
  longIdx.forEach((origIdx, newIdx) => {
    full[origIdx] = longAssignments[newIdx];
  });

  for (let i = 0; i < segments.length; i++) {
    if (longIdx.includes(i)) continue;
    let bestSim = -Infinity;
    let bestCluster = 0;
    for (let li = 0; li < longIdx.length; li++) {
      const sim = cosineSim(vectors[i], longVectors[li]);
      if (sim > bestSim) {
        bestSim = sim;
        bestCluster = longAssignments[li];
      }
    }
    full[i] = bestCluster;
  }

  return full;
}
