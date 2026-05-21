import { create } from 'zustand';

export type Route = 'recording' | 'transcript' | 'summary' | 'settings' | 'advanced';

interface RouteState {
  route: Route;
  navigate: (route: Route) => void;
}

export const useRouteStore = create<RouteState>((set) => ({
  route: 'recording',
  navigate: (route) => set({ route }),
}));
