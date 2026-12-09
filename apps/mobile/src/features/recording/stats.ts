/** Live statistics of a track, computed point by point (also used to rebuild them after a restart). */

/** Below this speed (m/s) the user counts as standing still. */
export const MOVING_SPEED_MS = 0.3;
/** Points less precise than this (metres) are ignored. */
export const MAX_ACCURACY_M = 50;
/** Altitude changes smaller than this (metres) are noise, not climbing. */
const ELE_THRESHOLD_M = 3;
const ELE_WINDOW = 5;
const EARTH_RADIUS_M = 6_371_000;

export interface TrackPoint {
  lon: number;
  lat: number;
  ele: number | null;
  t: number;
  accuracy: number | null;
  speed: number | null;
}

export interface Stats {
  distanceM: number;
  movingMs: number;
  ascentM: number;
  descentM: number;
  /** Smoothed current altitude. */
  eleM: number | null;
  maxEleM: number | null;
  count: number;
  last: TrackPoint | null;
  eleWindow: number[];
  eleRef: number | null;
}

export const EMPTY_STATS: Stats = {
  distanceM: 0,
  movingMs: 0,
  ascentM: 0,
  descentM: 0,
  eleM: null,
  maxEleM: null,
  count: 0,
  last: null,
  eleWindow: [],
  eleRef: null,
};

export function haversineM(a: TrackPoint, b: TrackPoint): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Speed of a point in m/s: the one the device reports, else computed from the previous point. */
export function pointSpeed(previous: TrackPoint | null, point: TrackPoint): number {
  if (point.speed !== null) return point.speed;
  if (!previous) return 0;
  const seconds = (point.t - previous.t) / 1000;
  return seconds > 0 ? haversineM(previous, point) / seconds : 0;
}

/**
 * Adds a point. With `counting` false (paused) only the last position moves on, so the
 * distance between the pause and the resume is not counted.
 */
export function applyPoint(stats: Stats, point: TrackPoint, counting: boolean): Stats {
  const previous = stats.last;
  if (!counting || !previous) {
    return { ...stats, last: point, count: counting ? stats.count + 1 : stats.count };
  }
  const speed = pointSpeed(previous, point);
  const moving = speed >= MOVING_SPEED_MS;
  const dt = Math.max(0, point.t - previous.t);
  const next: Stats = {
    ...stats,
    last: point,
    count: stats.count + 1,
    distanceM: stats.distanceM + (moving ? haversineM(previous, point) : 0),
    movingMs: stats.movingMs + (moving ? dt : 0),
  };
  if (point.ele !== null) {
    const window = [...stats.eleWindow, point.ele].slice(-ELE_WINDOW);
    const smooth = window.reduce((sum, value) => sum + value, 0) / window.length;
    next.eleWindow = window;
    next.eleM = smooth;
    next.maxEleM = stats.maxEleM === null ? smooth : Math.max(stats.maxEleM, smooth);
    if (stats.eleRef === null) {
      next.eleRef = smooth;
    } else if (smooth - stats.eleRef >= ELE_THRESHOLD_M) {
      next.ascentM = stats.ascentM + (smooth - stats.eleRef);
      next.eleRef = smooth;
    } else if (stats.eleRef - smooth >= ELE_THRESHOLD_M) {
      next.descentM = stats.descentM + (stats.eleRef - smooth);
      next.eleRef = smooth;
    }
  }
  return next;
}

export function statsFromPoints(points: readonly TrackPoint[]): Stats {
  return points.reduce((stats, point) => applyPoint(stats, point, true), EMPTY_STATS);
}

/** Average pace in seconds per kilometre while moving, `null` until there is enough distance. */
export function paceSecondsPerKm(stats: Stats): number | null {
  if (stats.distanceM < 20 || stats.movingMs <= 0) return null;
  return stats.movingMs / 1000 / (stats.distanceM / 1000);
}
