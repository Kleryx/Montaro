'use client';

import type { Map as MapLibreMap } from 'maplibre-gl';
import { createContext, useContext } from 'react';

export interface MapContextValue {
  /** The MapLibre map, or `null` before it is created. */
  map: MapLibreMap | null;
  /** Grows by one each time a style finishes loading (first load, theme or language change). */
  styleVersion: number;
  /** `prefers-reduced-motion`: pass `{ animate: !reducedMotion }` to camera moves. */
  reducedMotion: boolean;
}

export const MapContext = createContext<MapContextValue | null>(null);

/** The map of the closest `MapView`; throws outside one. */
export function useMap(): MapContextValue {
  const value = useContext(MapContext);
  if (!value) throw new Error('useMap() must be used inside <MapView>.');
  return value;
}
