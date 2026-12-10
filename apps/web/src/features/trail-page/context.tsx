'use client';

import { createContext, useContext } from 'react';

import type { TrailDetail } from './api';

export type Direction = 'forward' | 'reverse';

export interface TrailPageContextValue {
  trail: TrailDetail;
  direction: Direction;
  setDirection: (direction: Direction) => void;
  /** Shows a marker on the map at `meters` along the trail; `null` removes it. */
  highlightDistance: (meters: number | null) => void;
  /** The distance last passed to `highlightDistance`. */
  highlightedDistance: number | null;
  /** The place hovered or focused in the list or on the map; `null` when none. */
  activePoiId: string | null;
  setActivePoiId: (id: string | null) => void;
  /** The place last chosen by a click; `nonce` makes choosing the same place twice a new event. */
  selectedPoi: { id: string; nonce: number } | null;
  selectPoi: (id: string) => void;
}

export const TrailPageContext = createContext<TrailPageContextValue | null>(null);

/** The trail page state; throws outside `TrailPage`. */
export function useTrailPage(): TrailPageContextValue {
  const value = useContext(TrailPageContext);
  if (!value) throw new Error('useTrailPage() must be used inside <TrailPage>.');
  return value;
}
