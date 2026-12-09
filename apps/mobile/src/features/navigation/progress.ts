/** Pure progress along the route: distance, remaining ascent, estimated arrival. */
import type { Projection, Route } from './geometry';
import { ascentBetween, type ElevationProfile } from './profile';

/** Within this distance (metres) of the end, after at least half of the route, the route is done. */
export const ARRIVAL_M = 30;
const ARRIVAL_MIN_FRACTION = 0.5;

export interface NavProgress {
  alongM: number;
  /** Distance from the position to the route. */
  offsetM: number;
  coveredM: number;
  remainingM: number;
  totalM: number;
  /** Ascent still to climb; `null` when the elevations are unknown. */
  ascentRemainingM: number | null;
  /** Time still needed, from the duration of the whole route; `null` when it is unknown. */
  remainingDurationS: number | null;
  /** Estimated arrival (epoch milliseconds): the current time plus the remaining duration. */
  etaMs: number | null;
  /** Current altitude from the position; `null` when the device gives none. */
  altitudeM: number | null;
  arrived: boolean;
}

/** The time that is left, in proportion to the distance that is left; `null` when unknown. */
export function remainingDurationS(
  durationS: number | null,
  remainingM: number,
  totalM: number,
): number | null {
  if (durationS === null || !Number.isFinite(durationS) || durationS < 0 || totalM <= 0) return null;
  return durationS * Math.max(0, Math.min(1, remainingM / totalM));
}

/** The estimated arrival: now plus the remaining duration. Updates with every position. */
export function estimateArrival(
  nowMs: number,
  durationS: number | null,
  remainingM: number,
  totalM: number,
): number | null {
  const left = remainingDurationS(durationS, remainingM, totalM);
  return left === null ? null : nowMs + left * 1000;
}

export function computeProgress(input: {
  route: Route;
  profile: ElevationProfile | null;
  /** Duration of the whole route in seconds; `null` when unknown. */
  durationS: number | null;
  projection: Projection;
  nowMs: number;
  altitudeM: number | null;
}): NavProgress {
  const { route, projection } = input;
  const totalM = route.totalM;
  const alongM = Math.max(0, Math.min(totalM, projection.alongM));
  const remainingM = Math.max(0, totalM - alongM);
  return {
    alongM,
    offsetM: projection.offsetM,
    coveredM: alongM,
    remainingM,
    totalM,
    ascentRemainingM: ascentBetween(input.profile, totalM, alongM, totalM),
    remainingDurationS: remainingDurationS(input.durationS, remainingM, totalM),
    etaMs: estimateArrival(input.nowMs, input.durationS, remainingM, totalM),
    altitudeM: input.altitudeM,
    arrived: remainingM <= ARRIVAL_M && alongM >= totalM * ARRIVAL_MIN_FRACTION,
  };
}
