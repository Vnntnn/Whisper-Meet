// meetingStore.ts — Zustand state for the meeting session.
// Key invariant: sttUpdateSegment MUST NOT overwrite user_edited segments.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ── Domain types ──────────────────────────────────────────────────────────────

export interface TranscriptSegment {
  id: string;
  text: string;
  speaker_id: string;
  start_ms: number;
  end_ms: number;
  /** 'user_edited' segments are immutable — STT must never overwrite them. */
  source: 'stt' | 'user_edited';
  /** 0.0–1.0; < 0.7 → yellow underline in TranscriptEditor */
  confidence: number;
  /** true while the user is actively editing this segment inline */
  locked: boolean;
}

export interface Speaker {
  id: string;
  name: string;
  /** CSS color string, e.g. '#7c3aed' */
  color: string;
  /** 256-dim ECAPA-TDNN embedding */
  embedding: Float32Array;
  sample_count: number;
}

export type RecordingState = 'idle' | 'recording' | 'processing' | 'summarizing';

// ── Speaker color palette ─────────────────────────────────────────────────────

const SPEAKER_COLORS = [
  '#7c3aed', '#2563eb', '#059669', '#d97706',
  '#dc2626', '#db2777', '#0891b2', '#65a30d',
];

// ── Store shape ───────────────────────────────────────────────────────────────

interface MeetingStore {
  segments: TranscriptSegment[];
  speakers: Speaker[];
  summary: string;
  recordingState: RecordingState;
  /** Maps segment.id → original STT text for undo support */
  originalTexts: Record<string, string>;
  /** Id of the most recent user-edited segment; targets Cmd/Ctrl+Z undo. */
  lastUserEditedId: string | null;

  // ── Segment actions ──────────────────────────────────────────────────────
  /**
   * Apply an STT-produced segment.  If a segment with the same id already
   * exists AND its source is 'user_edited', the update is silently dropped.
   * This is the CRITICAL guard that protects user edits.
   */
  sttUpdateSegment: (seg: TranscriptSegment) => void;

  /** Lock a segment for inline editing (called on focus). */
  lockSegment: (id: string) => void;

  /**
   * Commit the user's edit: sets text, marks source='user_edited', unlocks.
   * Preserves the original STT text for Undo.
   */
  commitUserEdit: (id: string, newText: string) => void;

  /** Undo last edit — reverts text to the saved original STT value. */
  undoSegmentEdit: (id: string) => void;

  // ── Speaker actions ──────────────────────────────────────────────────────
  addSpeaker: (speaker: Omit<Speaker, 'color'> & { color?: string }) => void;

  /** Rename a speaker and persist via Zustand persist middleware. */
  renameSpeaker: (speakerId: string, name: string) => void;

  // ── Session controls ─────────────────────────────────────────────────────
  setSummary: (text: string) => void;
  setRecordingState: (state: RecordingState) => void;

  /** Clear all segments and summary for a new meeting session. */
  resetSession: () => void;
}

// ── Store implementation ───────────────────────────────────────────────────────

export const useMeetingStore = create<MeetingStore>()(
  persist(
    (set, get) => ({
      segments: [],
      speakers: [],
      summary: '',
      recordingState: 'idle',
      originalTexts: {},
      lastUserEditedId: null,

      sttUpdateSegment: (seg) =>
        set((state) => {
          const existing = state.segments.find(s => s.id === seg.id);

          // CRITICAL GUARD: never overwrite a segment the user has edited.
          if (existing?.source === 'user_edited') {
            return state;
          }

          if (!existing) {
            // New segment from STT: store original text for potential undo.
            return {
              segments: [...state.segments, seg],
              originalTexts: { ...state.originalTexts, [seg.id]: seg.text },
            };
          }

          // Update existing STT segment (e.g. re-transcription of same chunk).
          return {
            segments: state.segments.map(s => (s.id === seg.id ? seg : s)),
            originalTexts: { ...state.originalTexts, [seg.id]: seg.text },
          };
        }),

      lockSegment: (id) =>
        set((state) => ({
          segments: state.segments.map(s =>
            s.id === id ? { ...s, locked: true } : s,
          ),
        })),

      commitUserEdit: (id, newText) =>
        set((state) => {
          const seg = state.segments.find(s => s.id === id);
          if (!seg) return state;

          // Preserve original STT text only if this is the first user edit.
          const alreadyHasOriginal = id in state.originalTexts;
          const originalTexts = alreadyHasOriginal
            ? state.originalTexts
            : { ...state.originalTexts, [id]: seg.text };

          return {
            segments: state.segments.map(s =>
              s.id === id
                ? { ...s, text: newText, source: 'user_edited', locked: false }
                : s,
            ),
            originalTexts,
            lastUserEditedId: id,
          };
        }),

      undoSegmentEdit: (id) =>
        set((state) => {
          const original = state.originalTexts[id];
          if (original === undefined) return state;
          return {
            segments: state.segments.map(s =>
              s.id === id
                ? { ...s, text: original, source: 'stt', locked: false }
                : s,
            ),
            lastUserEditedId: state.lastUserEditedId === id ? null : state.lastUserEditedId,
          };
        }),

      addSpeaker: (speaker) =>
        set((state) => {
          const color =
            speaker.color ??
            SPEAKER_COLORS[state.speakers.length % SPEAKER_COLORS.length];
          return { speakers: [...state.speakers, { ...speaker, color }] };
        }),

      renameSpeaker: (speakerId, name) =>
        set((state) => ({
          speakers: state.speakers.map(sp =>
            sp.id === speakerId ? { ...sp, name } : sp,
          ),
        })),

      setSummary: (text) => set({ summary: text }),

      setRecordingState: (recordingState) => set({ recordingState }),

      resetSession: () =>
        set({
          segments: [],
          summary: '',
          originalTexts: {},
          recordingState: 'idle',
          lastUserEditedId: null,
        }),
    }),
    {
      name: 'ama-meeting-store',
      // Omit non-serializable Float32Array from persistence (re-computed from audio).
      partialize: (state) => ({
        segments: state.segments,
        speakers: state.speakers.map(({ embedding: _e, ...rest }) => rest),
        summary: state.summary,
        originalTexts: state.originalTexts,
        lastUserEditedId: state.lastUserEditedId,
      }),
    },
  ),
);

// ── Selector helpers ──────────────────────────────────────────────────────────

/** Segments sorted by start_ms (ascending time order). */
export function selectSortedSegments(store: MeetingStore): TranscriptSegment[] {
  return [...store.segments].sort((a, b) => a.start_ms - b.start_ms);
}
