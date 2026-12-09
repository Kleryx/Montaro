'use client';

import { useLocale } from 'next-intl';
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';

import { fetchTrailPage, type TrailSummary } from '@/features/explore/api';

const TIMEOUT_MS = 10_000;
/** Cards in the row, as for the trails loaded on the server. */
export const ROW_COUNT = 10;

/** Two decimals, about 1 km: enough to sort by distance, no more precise than that. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export type NearState =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'loading' }
  | { kind: 'ok'; trails: TrailSummary[]; lon: number; lat: number }
  | { kind: 'empty' }
  | { kind: 'denied' }
  | { kind: 'error' };

interface NearContext {
  state: NearState;
  /** Asks for the location (only ever on a click) and loads the closest trails. */
  locate: () => void;
}

const Context = createContext<NearContext | null>(null);

export function useNearTrails(): NearContext {
  const value = useContext(Context);
  if (!value) throw new Error('useNearTrails needs <NearTrailsProvider>');
  return value;
}

/**
 * "Trails near you" on the landing page (#660). The location is asked for only when the visitor
 * clicks, never on load. With it, the trail row shows the closest trails
 * (`near=lon,lat&sort=distance`); refused, unavailable or failed, the row keeps the trails to
 * discover and says why.
 */
export function NearTrailsProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [state, setState] = useState<NearState>({ kind: 'idle' });
  const busy = useRef(false);

  const locate = useCallback(() => {
    if (busy.current) return;
    if (!('geolocation' in navigator)) {
      setState({ kind: 'denied' });
      return;
    }
    busy.current = true;
    setState({ kind: 'locating' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const lon = round(coords.longitude);
        const lat = round(coords.latitude);
        setState({ kind: 'loading' });
        const query = new URLSearchParams({ locale, near: `${lon},${lat}`, sort: 'distance' });
        fetchTrailPage(query.toString(), null, AbortSignal.timeout(TIMEOUT_MS))
          .then((page) => {
            const trails = page.items.slice(0, ROW_COUNT);
            setState(trails.length > 0 ? { kind: 'ok', trails, lon, lat } : { kind: 'empty' });
          })
          .catch(() => setState({ kind: 'error' }))
          .finally(() => {
            busy.current = false;
          });
      },
      () => {
        busy.current = false;
        setState({ kind: 'denied' });
      },
      { enableHighAccuracy: false, timeout: TIMEOUT_MS, maximumAge: 600_000 },
    );
  }, [locale]);

  return <Context.Provider value={{ state, locate }}>{children}</Context.Provider>;
}
