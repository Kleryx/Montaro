import { describePosition, type DescribeLocale, type PositionDescription } from '@montaro/geo';
import { useEffect, useState } from 'react';

import { fetchNearbyLandmarks, loadCachedLandmarks } from './landmarks';
import type { StoredPosition } from './position';

export type LandmarksState =
  | { status: 'loading' }
  | { status: 'ready'; description: PositionDescription; source: 'cache' | 'online' };

/**
 * Describes the position with saved landmarks first (instant, offline), then with the API when
 * online and it answers with something. A failed request keeps the offline description.
 */
export function useLandmarks(
  position: StoredPosition | null,
  locale: DescribeLocale,
  offline: boolean,
): LandmarksState {
  const [state, setState] = useState<LandmarksState>({ status: 'loading' });
  const lat = position?.lat;
  const lon = position?.lon;
  const accuracy = position?.accuracy_m ?? null;

  useEffect(() => {
    if (lat === undefined || lon === undefined) {
      setState({ status: 'loading' });
      return;
    }
    let cancelled = false;
    const here = { lat, lon, accuracy_m: accuracy };
    const cached = describePosition(here, loadCachedLandmarks(), locale);
    setState({ status: 'ready', description: cached, source: 'cache' });
    if (offline) return;
    void fetchNearbyLandmarks(lat, lon)
      .then((pois) => {
        if (cancelled) return;
        const online = describePosition(here, pois, locale);
        if (online.references.length > 0) {
          setState({ status: 'ready', description: online, source: 'online' });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lat, lon, accuracy, locale, offline]);

  return state;
}
