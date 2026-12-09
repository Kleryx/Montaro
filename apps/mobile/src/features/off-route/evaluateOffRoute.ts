/** Pure off-route logic: no timers, no device calls. The caller performs the effects it returns. */
import { projectOnRoute, type Route } from '../navigation/geometry';

/** Positions less precise than this (metres) are ignored. */
export const MAX_ACCURACY_M = 30;
/** Distance above the threshold must last longer than this to warn. */
export const OUTSIDE_MS = 30_000;
/** Distance under the threshold must last this long to end the warning. */
export const RETURN_MS = 10_000;
/** At most one warning in this time. */
export const WARN_INTERVAL_MS = 120_000;

export const THRESHOLDS_M = [30, 50, 100] as const;
export type ThresholdM = (typeof THRESHOLDS_M)[number];
export const DEFAULT_THRESHOLD_M: ThresholdM = 50;

export interface OffRouteSettings {
  thresholdM: ThresholdM;
}

export interface OffRouteState {
  /** Time (ms) of the first accepted position over the threshold; `null` while on the route. */
  outsideSince: number | null;
  /** Time (ms) of the first accepted position back under the threshold, while the warning is shown. */
  insideSince: number | null;
  /** The warning band is shown. */
  active: boolean;
  /** Time (ms) of the last warning (vibration and notification). */
  lastWarnAt: number | null;
  /** Time (ms) of the last accepted position. */
  lastT: number | null;
}

export const INITIAL_OFF_ROUTE_STATE: OffRouteState = {
  outsideSince: null,
  insideSince: null,
  active: false,
  lastWarnAt: null,
  lastT: null,
};

export interface OffRoutePosition {
  lon: number;
  lat: number;
  /** Accuracy in metres; `null` when the device gives none (the position is then ignored). */
  accuracy: number | null;
  /** Unix time in milliseconds. */
  t: number;
}

export interface NearestPoint {
  lon: number;
  lat: number;
  /** Direction from the position to the point, degrees clockwise from north. */
  bearingDeg: number;
}

export type OffRouteEffect = { kind: 'warn'; distanceM: number } | { kind: 'recovered' };

export interface OffRouteResult {
  state: OffRouteState;
  /** What the caller must do now; `null` for nothing. */
  effect: OffRouteEffect | null;
  /** Distance to the route in metres; `null` when the position was ignored. */
  distanceM: number | null;
  /** Nearest point of the route; `null` when unknown. */
  nearest: NearestPoint | null;
}

const RAD = Math.PI / 180;

/** The point at `alongM` metres along the route; `null` when the route has no segments. */
export function pointAtAlong(route: Route, alongM: number): { lon: number; lat: number } | null {
  if (route.segments.length === 0) return null;
  const clamped = Math.max(0, Math.min(route.totalM, alongM));
  let chosen = route.segments[route.segments.length - 1];
  for (const seg of route.segments) {
    if (clamped <= seg.startM + seg.lengthM) {
      chosen = seg;
      break;
    }
  }
  if (chosen === undefined) return null;
  const t = chosen.lengthM === 0 ? 0 : Math.max(0, Math.min(1, (clamped - chosen.startM) / chosen.lengthM));
  return { lon: chosen.ax + t * (chosen.bx - chosen.ax), lat: chosen.ay + t * (chosen.by - chosen.ay) };
}

/** Direction in degrees clockwise from north, on a local equidistant plane. */
export function bearingDeg(fromLon: number, fromLat: number, toLon: number, toLat: number): number {
  const east = (toLon - fromLon) * Math.cos(fromLat * RAD);
  const north = toLat - fromLat;
  const deg = Math.atan2(east, north) / RAD;
  return (deg + 360) % 360;
}

/**
 * Time logic on a distance already known. `distanceM` is the distance from the position to the
 * route; the position is ignored when its accuracy is missing or worse than `MAX_ACCURACY_M`.
 */
export function evaluateOffset(
  state: OffRouteState,
  sample: { distanceM: number; accuracy: number | null; t: number },
  settings: OffRouteSettings,
): { state: OffRouteState; effect: OffRouteEffect | null; ignored: boolean } {
  const { distanceM, accuracy, t } = sample;
  const imprecise = accuracy === null || !Number.isFinite(accuracy) || accuracy > MAX_ACCURACY_M;
  const stale = state.lastT !== null && t < state.lastT;
  if (imprecise || stale || !Number.isFinite(distanceM) || !Number.isFinite(t)) {
    return { state, effect: null, ignored: true };
  }

  let { outsideSince, insideSince, active, lastWarnAt } = state;
  let effect: OffRouteEffect | null = null;

  if (distanceM > settings.thresholdM) {
    insideSince = null;
    outsideSince ??= t;
    if (t - outsideSince > OUTSIDE_MS) {
      active = true;
      if (lastWarnAt === null || t - lastWarnAt >= WARN_INTERVAL_MS) {
        lastWarnAt = t;
        effect = { kind: 'warn', distanceM: Math.round(distanceM) };
      }
    }
  } else {
    outsideSince = null;
    if (active) {
      insideSince ??= t;
      if (t - insideSince >= RETURN_MS) {
        active = false;
        insideSince = null;
        effect = { kind: 'recovered' };
      }
    } else {
      insideSince = null;
    }
  }

  return { state: { outsideSince, insideSince, active, lastWarnAt, lastT: t }, effect, ignored: false };
}

/** Distance from the position to the route line, then the time logic of `evaluateOffset`. */
export function evaluateOffRoute(
  state: OffRouteState,
  position: OffRoutePosition,
  route: Route,
  settings: OffRouteSettings,
): OffRouteResult {
  const projection = projectOnRoute(route, position.lon, position.lat, null);
  if (projection === null) return { state, effect: null, distanceM: null, nearest: null };
  const result = evaluateOffset(
    state,
    { distanceM: projection.offsetM, accuracy: position.accuracy, t: position.t },
    settings,
  );
  if (result.ignored) return { state, effect: null, distanceM: null, nearest: null };
  const point = pointAtAlong(route, projection.alongM);
  const nearest =
    point === null
      ? null
      : { ...point, bearingDeg: bearingDeg(position.lon, position.lat, point.lon, point.lat) };
  return { state: result.state, effect: result.effect, distanceM: projection.offsetM, nearest };
}

