import { create } from 'zustand';

export type ChunkStatus = 'done' | 'active' | 'pending';

export interface Chunk {
  id: string;
  status: ChunkStatus;
}

const WAVE_BARS = 40;
const emptyAmps = (): number[] => new Array(WAVE_BARS).fill(0);

interface RecordingSession {
  isRecording: boolean;
  durationMs: number;
  chunks: Chunk[];
  speechRatio: number | null;
  amplitudes: number[];
  start: () => void;
  stop: () => void;
  tick: (deltaMs: number) => void;
  setAmplitudes: (amps: number[]) => void;
  pushChunk: (chunk: Chunk) => void;
  updateChunk: (id: string, status: ChunkStatus) => void;
  setSpeechRatio: (r: number | null) => void;
  reset: () => void;
}

export const useRecordingStore = create<RecordingSession>((set) => ({
  isRecording: false,
  durationMs: 0,
  chunks: [],
  speechRatio: null,
  amplitudes: emptyAmps(),
  start: () => set({ isRecording: true }),
  stop: () => set({ isRecording: false }),
  tick: (deltaMs) => set((s) => ({ durationMs: s.durationMs + deltaMs })),
  setAmplitudes: (amplitudes) => set({ amplitudes }),
  pushChunk: (chunk) => set((s) => ({ chunks: [...s.chunks, chunk] })),
  updateChunk: (id, status) =>
    set((s) => ({
      chunks: s.chunks.map((c) => (c.id === id ? { ...c, status } : c)),
    })),
  setSpeechRatio: (speechRatio) => set({ speechRatio }),
  reset: () =>
    set({
      isRecording: false,
      durationMs: 0,
      chunks: [],
      speechRatio: null,
      amplitudes: emptyAmps(),
    }),
}));
