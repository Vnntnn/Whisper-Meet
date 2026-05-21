import { create } from 'zustand';

export type PipelineStatus = 'idle' | 'recording' | 'processing' | 'summarizing';

interface StatusState {
  status: PipelineStatus;
  setStatus: (s: PipelineStatus) => void;
}

export const useStatusStore = create<StatusState>((set) => ({
  status: 'idle',
  setStatus: (status) => set({ status }),
}));
