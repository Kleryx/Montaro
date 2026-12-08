import { create } from 'zustand';

import type { ExitGeometry } from './api';

export interface ExitRoute {
  id: string;
  /** Text drawn along the line; the line is dashed, so colour is never the only cue. */
  label: string;
  geometry: ExitGeometry;
}

interface ExitsOverlayState {
  routes: ExitRoute[];
  setRoutes: (routes: ExitRoute[]) => void;
}

/** Bridge between `ExitsSection` (outside the map) and `ExitsMapLayer` (inside `MapView`). */
export const useExitsOverlay = create<ExitsOverlayState>((set) => ({
  routes: [],
  setRoutes: (routes) => set({ routes }),
}));
