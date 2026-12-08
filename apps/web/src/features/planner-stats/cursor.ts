import { create } from 'zustand';

/**
 * Where the elevation profile cursor points on the map, as `[lon, lat]`. `PlannerStats` (in the
 * side panel) writes it and `PlannerStatsMarker` (inside the map) draws it.
 */
export const usePlannerCursor = create<{
  position: [number, number] | null;
  set: (position: [number, number] | null) => void;
}>((set) => ({ position: null, set: (position) => set({ position }) }));
