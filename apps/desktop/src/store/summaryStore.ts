import { create } from 'zustand';

export interface Cluster {
  id: string;
  label: string;
  text: string;
}

interface SummaryState {
  keywords: string[];
  clusters: Cluster[];
  setKeywords: (kw: string[]) => void;
  setClusters: (cl: Cluster[]) => void;
  reset: () => void;
}

export const useSummaryStore = create<SummaryState>((set) => ({
  keywords: [],
  clusters: [],
  setKeywords: (keywords) => set({ keywords }),
  setClusters: (clusters) => set({ clusters }),
  reset: () => set({ keywords: [], clusters: [] }),
}));
