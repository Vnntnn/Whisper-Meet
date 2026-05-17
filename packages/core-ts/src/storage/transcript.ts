// transcript.ts — TranscriptSegment type and in-memory CRUD helpers.
// No platform imports — works identically on Tauri and React Native.

export interface TranscriptSegment {
  /** UUID v4 */
  id: string;
  /** UTF-8 text, may contain Thai + English */
  text: string;
  /** UUID of the assigned speaker, or 'unknown' */
  speaker_id: string;
  /** Milliseconds from recording start */
  start_ms: number;
  end_ms: number;
  /** 'user_edited' segments are immutable by subsequent STT output */
  source: 'stt' | 'user_edited';
  /** 0.0–1.0; < 0.7 → show yellow underline in UI */
  confidence: number;
  /** true while user is editing this segment inline */
  locked: boolean;
}

/** Create a new STT-sourced segment with sensible defaults. */
export function createSegment(
  partial: Pick<TranscriptSegment, 'id' | 'text' | 'start_ms' | 'end_ms'> &
    Partial<TranscriptSegment>,
): TranscriptSegment {
  return {
    speaker_id: 'unknown',
    source: 'stt',
    confidence: 1.0,
    locked: false,
    ...partial,
  };
}

/** Find segment by id. Returns undefined if not found. */
export function findSegment(
  segments: TranscriptSegment[],
  id: string,
): TranscriptSegment | undefined {
  return segments.find(s => s.id === id);
}

/** Update a segment by id. Immutable — returns a new array. */
export function updateSegment(
  segments: TranscriptSegment[],
  id: string,
  patch: Partial<TranscriptSegment>,
): TranscriptSegment[] {
  return segments.map(s => (s.id === id ? { ...s, ...patch } : s));
}

/** Remove a segment by id. Immutable — returns a new array. */
export function removeSegment(
  segments: TranscriptSegment[],
  id: string,
): TranscriptSegment[] {
  return segments.filter(s => s.id !== id);
}

/** Serialize segments to compact JSON string for local storage. */
export function serializeTranscript(segments: TranscriptSegment[]): string {
  return JSON.stringify(segments);
}

/** Deserialize from JSON string. Throws on malformed input. */
export function deserializeTranscript(json: string): TranscriptSegment[] {
  return JSON.parse(json) as TranscriptSegment[];
}
