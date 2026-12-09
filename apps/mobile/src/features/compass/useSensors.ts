/** Heading and position for the compass panel. Nothing is stored or sent; failures are reported, not hidden. */
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

import { isHeadingWeak, pickHeading } from './bearing';

export interface HeadingState {
  status: 'waiting' | 'ready' | 'unavailable';
  /** Degrees clockwise from north; `null` when the phone gives no valid value. */
  deg: number | null;
  reference: 'true' | 'magnetic' | null;
  weak: boolean;
}

export interface PositionState {
  status: 'waiting' | 'ready' | 'error' | 'denied';
  lon: number | null;
  lat: number | null;
  /** GPS altitude in metres; `null` when the phone gives none. */
  altitudeM: number | null;
  /** Vertical precision in metres; `null` when unknown. */
  altitudePrecisionM: number | null;
}

const INITIAL_HEADING: HeadingState = { status: 'waiting', deg: null, reference: null, weak: true };
const INITIAL_POSITION: PositionState = {
  status: 'waiting',
  lon: null,
  lat: null,
  altitudeM: null,
  altitudePrecisionM: null,
};

export function useHeading(): HeadingState {
  const [state, setState] = useState<HeadingState>(INITIAL_HEADING);
  useEffect(() => {
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;
    Location.watchHeadingAsync((heading) => {
      const trueDeg = pickHeading(heading.trueHeading, -1);
      const deg = trueDeg ?? pickHeading(-1, heading.magHeading);
      const next: HeadingState = {
        status: 'ready',
        deg,
        reference: deg === null ? null : trueDeg !== null ? 'true' : 'magnetic',
        weak: isHeadingWeak(typeof heading.accuracy === 'number' ? heading.accuracy : null),
      };
      setState((prev) =>
        prev.status === 'ready' &&
        prev.weak === next.weak &&
        prev.reference === next.reference &&
        prev.deg !== null &&
        next.deg !== null &&
        Math.abs(prev.deg - next.deg) < 1
          ? prev
          : next,
      );
    })
      .then((sub) => {
        if (cancelled) sub.remove();
        else subscription = sub;
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'unavailable', deg: null, reference: null, weak: true });
      });
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);
  return state;
}

export function usePosition(): PositionState {
  const [state, setState] = useState<PositionState>(INITIAL_POSITION);
  useEffect(() => {
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;
    const fail = (status: 'error' | 'denied'): void => {
      if (!cancelled) setState((prev) => ({ ...prev, status }));
    };
    Location.getForegroundPermissionsAsync()
      .then(async (permission) => {
        if (!permission.granted) {
          fail('denied');
          return;
        }
        const sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 3000, distanceInterval: 5 },
          (location) => {
            const { coords } = location;
            setState({
              status: 'ready',
              lon: coords.longitude,
              lat: coords.latitude,
              altitudeM: typeof coords.altitude === 'number' && Number.isFinite(coords.altitude) ? coords.altitude : null,
              altitudePrecisionM:
                typeof coords.altitudeAccuracy === 'number' && Number.isFinite(coords.altitudeAccuracy)
                  ? coords.altitudeAccuracy
                  : null,
            });
          },
        );
        if (cancelled) sub.remove();
        else subscription = sub;
      })
      .catch(() => fail('error'));
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);
  return state;
}
