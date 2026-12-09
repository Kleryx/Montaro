import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';

/** If the GPS does not answer within this time, the last known position is shown. */
export const GPS_TIMEOUT_MS = 20_000;
export const LAST_POSITION_KEY = 'montaro_emergency_last_position';

export interface StoredPosition {
  lat: number;
  lon: number;
  accuracy_m: number | null;
  /** Unix time in milliseconds when the position was measured. */
  timestamp: number;
}

export type PositionState =
  | { status: 'idle' | 'locating' | 'denied' | 'unavailable' }
  | { status: 'fix'; position: StoredPosition }
  | { status: 'last-known'; position: StoredPosition };

/** Age of a position in whole minutes (never negative). */
export function ageMinutes(timestamp: number, now: number): number {
  return Math.max(0, Math.floor((now - timestamp) / 60_000));
}

function isStored(value: unknown): value is StoredPosition {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.lat === 'number' &&
    typeof v.lon === 'number' &&
    typeof v.timestamp === 'number' &&
    (v.accuracy_m === null || typeof v.accuracy_m === 'number')
  );
}

async function readStored(): Promise<StoredPosition | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_POSITION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isStored(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function fromLocation(location: Location.LocationObject): StoredPosition {
  return {
    lat: location.coords.latitude,
    lon: location.coords.longitude,
    accuracy_m: location.coords.accuracy ?? null,
    timestamp: location.timestamp,
  };
}

/** The most recent of the system's last known position and the one saved by the last fix. */
async function lastKnown(): Promise<StoredPosition | null> {
  const candidates: StoredPosition[] = [];
  try {
    const system = await Location.getLastKnownPositionAsync();
    if (system) candidates.push(fromLocation(system));
  } catch {
    // The saved position below is still tried.
  }
  const saved = await readStored();
  if (saved) candidates.push(saved);
  candidates.sort((a, b) => b.timestamp - a.timestamp);
  return candidates[0] ?? null;
}

function timeout(ms: number): Promise<'timeout'> {
  return new Promise((resolve) => setTimeout(() => resolve('timeout'), ms));
}

/** Current GPS position; after 20 s without an answer, the last known one with its age. */
export function useEmergencyPosition(timeoutMs: number = GPS_TIMEOUT_MS): {
  state: PositionState;
  locate(): void;
} {
  const [state, setState] = useState<PositionState>({ status: 'idle' });
  const run = useRef(0);

  const locate = useCallback(() => {
    const id = ++run.current;
    const update = (next: PositionState) => {
      if (run.current === id) setState(next);
    };
    update({ status: 'locating' });
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') {
          const stale = await lastKnown();
          update(stale ? { status: 'last-known', position: stale } : { status: 'denied' });
          return;
        }
        const result = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
          timeout(timeoutMs),
        ]);
        if (result !== 'timeout') {
          const position = fromLocation(result);
          update({ status: 'fix', position });
          void AsyncStorage.setItem(LAST_POSITION_KEY, JSON.stringify(position)).catch(() => {});
          return;
        }
        const stale = await lastKnown();
        update(stale ? { status: 'last-known', position: stale } : { status: 'unavailable' });
      } catch {
        const stale = await lastKnown();
        update(stale ? { status: 'last-known', position: stale } : { status: 'unavailable' });
      }
    })();
  }, [timeoutMs]);

  useEffect(() => {
    locate();
    return () => {
      run.current += 1;
    };
  }, [locate]);

  return { state, locate };
}
