'use client';

import { useCallback, useRef, useState } from 'react';

export type LocationState =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'ok'; point: [number, number] }
  | { kind: 'denied' };

/**
 * The visitor's position, asked for only after a click and kept in memory only: it is never
 * stored or sent anywhere.
 */
export function useUserLocation() {
  const [state, setState] = useState<LocationState>({ kind: 'idle' });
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
        busy.current = false;
        setState({ kind: 'ok', point: [coords.longitude, coords.latitude] });
      },
      () => {
        busy.current = false;
        setState({ kind: 'denied' });
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }, []);

  return { state, locate };
}
