// usePipeline.ts — Connects the React UI to Tauri IPC commands.
// Provides typed wrappers around the 5 commands from Phase 2.

import { useCallback } from 'react';
import { useMeetingStore, type TranscriptSegment } from '../store/meetingStore.js';

// ── Local Tauri invoke shim ───────────────────────────────────────────────────
// Avoids a hard dependency on @tauri-apps/api at build-time;
// production build wires in the real __TAURI__.invoke.

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const w = window as unknown as {
    __TAURI__?: {
      core?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<T> };
      invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  };
  const fn = w.__TAURI__?.core?.invoke ?? w.__TAURI__?.invoke;
  if (!fn) throw new Error(`Tauri runtime not found (cmd: ${cmd})`);
  return fn(cmd, args);
}

// ── Return type ───────────────────────────────────────────────────────────────

export interface PipelineActions {
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  loadModel: (modelId: string) => Promise<void>;
  unloadModel: (modelId: string) => Promise<void>;
  generateSummary: (prompt: string, maxTokens?: number) => Promise<string>;
  getDeviceTier: () => Promise<'high' | 'mid' | 'low'>;
  /** Apply a segment received from the STT backend.  Guards user edits. */
  receiveSttSegment: (seg: TranscriptSegment) => void;
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function usePipeline(): PipelineActions {
  const { sttUpdateSegment, setRecordingState, setSummary } = useMeetingStore();

  const startRecording = useCallback(async () => {
    setRecordingState('recording');
    await invoke<void>('start_recording');
  }, [setRecordingState]);

  const stopRecording = useCallback(async () => {
    setRecordingState('processing');
    await invoke<void>('stop_recording');
    setRecordingState('idle');
  }, [setRecordingState]);

  const loadModel = useCallback(
    (modelId: string) => invoke<void>('load_model', { modelId }),
    [],
  );

  const unloadModel = useCallback(
    (modelId: string) => invoke<void>('unload_model', { modelId }),
    [],
  );

  const generateSummary = useCallback(
    async (prompt: string, maxTokens = 400): Promise<string> => {
      setRecordingState('summarizing');
      const result = await invoke<string>('generate_summary', { prompt, maxTokens });
      setSummary(result);
      setRecordingState('idle');
      return result;
    },
    [setRecordingState, setSummary],
  );

  const getDeviceTier = useCallback(
    () => invoke<'high' | 'mid' | 'low'>('get_device_tier'),
    [],
  );

  const receiveSttSegment = useCallback(
    (seg: TranscriptSegment) => sttUpdateSegment(seg),
    [sttUpdateSegment],
  );

  return {
    startRecording,
    stopRecording,
    loadModel,
    unloadModel,
    generateSummary,
    getDeviceTier,
    receiveSttSegment,
  };
}
