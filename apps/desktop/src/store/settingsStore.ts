import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type SttModel = 'tiny' | 'base' | 'small';
export type LlmModel = '0.5b' | '1.5b' | 'phi-3';
export type Hardware = 'auto' | 'metal' | 'vulkan' | 'cpu';
export type ContextWindow = 1024 | 2048 | 4096 | 8192;
export type Threads = 'auto' | 1 | 2 | 4 | 8;

export const STT_LABELS: Record<SttModel, string> = {
  tiny: 'Whisper tiny',
  base: 'Whisper base',
  small: 'Whisper small',
};

export const LLM_LABELS: Record<LlmModel, string> = {
  '0.5b': 'Qwen 0.5B',
  '1.5b': 'Qwen 1.5B',
  'phi-3': 'Phi-3',
};

export const HARDWARE_LABELS: Record<Hardware, string> = {
  auto: 'Auto',
  metal: 'Metal',
  vulkan: 'Vulkan',
  cpu: 'CPU',
};

const ADVANCED_DEFAULTS = {
  sttModel: 'base' as SttModel,
  llmModel: '1.5b' as LlmModel,
  hardware: 'auto' as Hardware,
  contextWindow: 2048 as ContextWindow,
  threads: 'auto' as Threads,
};

interface SettingsFields {
  language: string;
  preserveEnglishTerms: boolean;
  chunkIntervalSec: number;
  noiseSuppression: boolean;
  autoSummarise: boolean;
  saveRawAudio: boolean;
  sttModel: SttModel;
  llmModel: LlmModel;
  hardware: Hardware;
  contextWindow: ContextWindow;
  threads: Threads;
}

interface SettingsState extends SettingsFields {
  update: (partial: Partial<SettingsFields>) => void;
  resetAdvanced: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: 'Thai',
      preserveEnglishTerms: true,
      chunkIntervalSec: 30,
      noiseSuppression: true,
      autoSummarise: true,
      saveRawAudio: false,
      ...ADVANCED_DEFAULTS,
      update: (partial) => set(partial),
      resetAdvanced: () => set(ADVANCED_DEFAULTS),
    }),
    { name: 'ama-settings' }
  )
);
