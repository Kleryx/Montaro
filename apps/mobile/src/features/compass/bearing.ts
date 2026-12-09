/** Pure compass maths: directions, distances and the route targets. No device calls. */
import { haversineM, type Route } from '../navigation/geometry';

const RAD = Math.PI / 180;

/** Heading accuracy at or below this value (0 to 3 scale of the phone) asks for a calibration. */
export const WEAK_HEADING_ACCURACY = 1;
/** A bend sharper than this (degrees) counts as a decision point on the route line. */
export const TURN_MIN_DEG = 45;
/** Distance (metres) on each side of a vertex used to measure a bend, so GPS jitter is not a turn. */
export const TURN_WINDOW_M = 30;
/** Farther than this from the route (metres), the altitude of the route "here" is not shown. */
export const MAX_OFFSET_FOR_PROFILE_M = 200;

const CARDINALS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type Cardinal = (typeof CARDINALS)[number];

/** Degrees in [0, 360). */
export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Initial bearing from the first point to the second, in degrees clockwise from true north. */
export function bearingDeg(fromLon: number, fromLat: number, toLon: number, toLat: number): number {
  const dLon = (toLon - fromLon) * RAD;
  const lat1 = fromLat * RAD;
  const lat2 = toLat * RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return normalizeDeg(Math.atan2(y, x) / RAD);
}

/** The angle to turn from the heading to the target, in (-180, 180]; positive is to the right. */
export function relativeDeg(targetDeg: number, headingDeg: number): number {
  const d = normalizeDeg(targetDeg - headingDeg);
  return d > 180 ? d - 360 : d;
}

export function cardinalOf(deg: number): Cardinal {
  return CARDINALS[Math.round(normalizeDeg(deg) / 45) % 8] ?? 'n';
}

export interface Point {
  lon: number;
  lat: number;
}

export interface Leg {
  bearingDeg: number;
  distanceM: number;
}

/** Straight-line direction and distance from one point to another. */
export function legTo(from: Point, to: Point): Leg {
  return {
    bearingDeg: bearingDeg(from.lon, from.lat, to.lon, to.lat),
    distanceM: haversineM(from.lon, from.lat, to.lon, to.lat),
  };
}

/** The heading to show: true north when the phone gives it, otherwise magnetic; `null` when neither is valid. */
export function pickHeading(trueHeading: number, magHeading: number): number | null {
  if (Number.isFinite(trueHeading) && trueHeading >= 0) return normalizeDeg(trueHeading);
  if (Number.isFinite(magHeading) && magHeading >= 0) return normalizeDeg(magHeading);
  return null;
}

/** Weak or unknown accuracy asks the user to move the phone in a figure of eight. */
export function isHeadingWeak(accuracy: number | null): boolean {
  return accuracy === null || !Number.isFinite(accuracy) || accuracy <= WEAK_HEADING_ACCURACY;
}

/** The last point of the route. */
export function routeEnd(route: Route): (Point & { alongM: number }) | null {
  const last = route.segments[route.segments.length - 1];
  return last ? { lon: last.bx, lat: last.by, alongM: route.totalM } : null;
}

interface PartRange {
  startM: number;
  endM: number;
}

function partRanges(route: Route): PartRange[] {
  const ranges: PartRange[] = [];
  let index = 0;
  for (const part of route.parts) {
    const count = part.length - 1;
    const first = route.segments[index];
    const last = route.segments[index + count - 1];
    if (first && last) ranges.push({ startM: first.startM, endM: last.startM + last.lengthM });
    index += count;
  }
  return ranges;
}

/** The point at a distance along the route (the distance must lie on the lines). */
export function pointAtAlong(route: Route, alongM: number): Point | null {
  for (const seg of route.segments) {
    if (alongM >= seg.startM && alongM <= seg.startM + seg.lengthM) {
      const t = seg.lengthM === 0 ? 0 : (alongM - seg.startM) / seg.lengthM;
      return { lon: seg.ax + (seg.bx - seg.ax) * t, lat: seg.ay + (seg.by - seg.ay) * t };
    }
  }
  return null;
}

export interface DecisionPoint extends Point {
  alongM: number;
  /** Size of the bend in degrees (0 to 180). */
  turnDeg: number;
}

/**
 * The next sharp bend of the route line after `alongM`. It comes only from the geometry of the
 * route (the data has no junction list), so it is a bend, not a confirmed junction. `null` when
 * no bend of at least `TURN_MIN_DEG` is left.
 */
export function nextDecisionPoint(route: Route, alongM: number): DecisionPoint | null {
  const ranges = partRanges(route);
  const candidates: DecisionPoint[] = [];
  for (let i = 1; i < route.segments.length; i += 1) {
    const prev = route.segments[i - 1];
    const cur = route.segments[i];
    if (!prev || !cur) continue;
    if (prev.bx !== cur.ax || prev.by !== cur.ay) continue;
    const v = cur.startM;
    if (v <= alongM + 5) continue;
    const range = ranges.find((r) => v >= r.startM && v <= r.endM);
    if (!range || v - TURN_WINDOW_M < range.startM || v + TURN_WINDOW_M > range.endM) continue;
    const before = pointAtAlong(route, v - TURN_WINDOW_M);
    const after = pointAtAlong(route, v + TURN_WINDOW_M);
    if (!before || !after) continue;
    const incoming = bearingDeg(before.lon, before.lat, cur.ax, cur.ay);
    const outgoing = bearingDeg(cur.ax, cur.ay, after.lon, after.lat);
    const turnDeg = Math.abs(relativeDeg(outgoing, incoming));
    if (turnDeg >= TURN_MIN_DEG) candidates.push({ lon: cur.ax, lat: cur.ay, alongM: v, turnDeg });
  }
  const first = candidates[0];
  if (!first) return null;
  // One bend gives several vertices in a row: keep the sharpest of them.
  let best = first;
  for (const c of candidates) {
    if (c.alongM - first.alongM > TURN_WINDOW_M) break;
    if (c.turnDeg > best.turnDeg) best = c;
  }
  return best;
}

/** Elevation of the profile at a distance along the route; `null` when the profile has no known elevation there. */
export function profileElevationAt(
  distancesM: readonly number[],
  elevationsM: readonly (number | null)[],
  routeLengthM: number,
  alongM: number,
): number | null {
  const points: { d: number; e: number }[] = [];
  distancesM.forEach((d, i) => {
    const e = elevationsM[i];
    if (typeof e === 'number' && Number.isFinite(e)) points.push({ d, e });
  });
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length < 2 || !first || !last) return null;
  const end = distancesM[distancesM.length - 1] ?? 0;
  const scale = routeLengthM > 0 && end > 0 ? end / routeLengthM : 1;
  const d = Math.max(0, Math.min(alongM, routeLengthM)) * scale;
  if (d <= first.d) return first.e;
  if (d >= last.d) return last.e;
  for (let i = 1; i < points.length; i += 1) {
    const b = points[i] as { d: number; e: number };
    const a = points[i - 1] as { d: number; e: number };
    if (d <= b.d) return b.d === a.d ? a.e : a.e + ((b.e - a.e) * (d - a.d)) / (b.d - a.d);
  }
  return null;
}
