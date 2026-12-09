/** Pure rules: when to take a sample and which network type a NetInfo state means. */
import type { NetInfoState } from '@react-native-community/netinfo';

import { SAMPLE_DISTANCE_M, SAMPLE_INTERVAL_MS, type NetworkType } from './types';

export interface SamplePosition {
  lon: number;
  lat: number;
  /** Unix time in milliseconds. */
  t: number;
}

const EARTH_RADIUS_M = 6_371_000;

export function distanceM(a: SamplePosition, b: SamplePosition): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** True for the first position, then once 200 m or 2 minutes have passed since the last sample. */
export function isSampleDue(last: SamplePosition | null, current: SamplePosition): boolean {
  if (last === null) return true;
  if (current.t - last.t >= SAMPLE_INTERVAL_MS) return true;
  return distanceM(last, current) >= SAMPLE_DISTANCE_M;
}

const GENERATIONS: Readonly<Record<string, NetworkType>> = {
  '2g': '2g',
  '3g': '3g',
  '4g': '4g',
  '5g': '5g',
};

/**
 * `none` only when NetInfo is sure there is no connection. On a mobile network the generation
 * comes from NetInfo. Wi-Fi and other links say nothing about the mobile signal, and an unknown
 * generation is not guessed: both give `null`, so no sample is taken.
 */
export function networkTypeFrom(
  state: Pick<NetInfoState, 'type' | 'isConnected'> & { details?: unknown },
): NetworkType | null {
  if (state.isConnected === false) return 'none';
  if (state.isConnected !== true || state.type !== 'cellular') return null;
  const details = state.details as { cellularGeneration?: string | null } | null | undefined;
  const generation = details?.cellularGeneration;
  return generation ? (GENERATIONS[generation] ?? null) : null;
}
