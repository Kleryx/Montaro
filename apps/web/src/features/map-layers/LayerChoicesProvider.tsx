'use client';

import { createContext, useContext, type ReactNode } from 'react';

import { useLayerChoices, type LayerChoicesState } from './useLayerChoices';

const LayerChoicesContext = createContext<LayerChoicesState | null>(null);

/**
 * One set of layer choices for one map. `useLayerChoices` applies the choices to the map and
 * listens to every `styledata`; two copies on the same map (the „Straturi” panel and the legend)
 * each kept their own base map and undid each other's visibility in a loop, so the map stopped
 * loading tiles after a change of base map. Every control of a map reads this single copy.
 */
export function LayerChoicesProvider({ children }: { children: ReactNode }) {
  const value = useLayerChoices();
  return <LayerChoicesContext.Provider value={value}>{children}</LayerChoicesContext.Provider>;
}

/** The map's layer choices; only inside `LayerChoicesProvider`. */
export function useSharedLayerChoices(): LayerChoicesState {
  const value = useContext(LayerChoicesContext);
  if (!value) throw new Error('useSharedLayerChoices needs a LayerChoicesProvider');
  return value;
}
