/** Pure: decision points along a route (marking changes and turns). No platform code here. */
import { haversineM, type Position, type Route } from '../navigation/geometry';

/** A turn is a change of direction of more than this many degrees. */
export const TURN_MIN_DEG = 45;
/** A turn only counts after a straight stretch of at least this many metres. */
export const STRAIGHT_MIN_M = 50;
/** How far (metres) before and after a vertex the direction is measured, to ignore GPS noise. */
const ARM_M = 20;
/** Vertices of one bend closer than this (metres) are merged into one decision point. */
const CLUSTER_M = 25;

export type MarkingShape = 'stripe' | 'cross' | 'triangle' | 'dot' | 'unknown';
export type MarkingColor = 'red' | 'blue' | 'yellow' | 'other' | 'unknown';

export interface RouteMarking {
  shape: MarkingShape;
  color: MarkingColor;
}

/** The marked trail used from `fromM` (metres along the route) until the next span. */
export interface MarkingSpan {
  fromM: number;
  marking: RouteMarking;
}

export type DecisionPoint =
  | { kind: 'marking'; alongM: number; marking: RouteMarking }
  | { kind: 'turn'; alongM: number; direction: 'left' | 'right'; angleDeg: number };

/**
 * The spans of marking from the trails a planned route uses (`trails_used`: in route order, each
 * with its length). Only the marking and the length are read; nothing else is assumed.
 */
export function markingSpansFromTrailsUsed(
  trails: readonly { marking: RouteMarking | null | undefined; length_m: number }[],
): MarkingSpan[] {
  const spans: MarkingSpan[] = [];
  let at = 0;
  for (const trail of trails) {
    if (trail.marking) spans.push({ fromM: at, marking: trail.marking });
    at += Number.isFinite(trail.length_m) && trail.length_m > 0 ? trail.length_m : 0;
  }
  return spans;
}

function isUnknown(m: RouteMarking): boolean {
  return m.shape === 'unknown' && m.color === 'unknown';
}

function sameMarking(a: RouteMarking, b: RouteMarking): boolean {
  return a.shape === b.shape && a.color === b.color;
}

/** Bearing in degrees (0 = north, clockwise) from `a` to `b`, on a local flat approximation. */
function bearingDeg(a: Position, b: Position): number {
  const lat = (((a[1] as number) + (b[1] as number)) / 2) * (Math.PI / 180);
  const dx = ((b[0] as number) - (a[0] as number)) * Math.cos(lat);
  const dy = (b[1] as number) - (a[1] as number);
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** Signed change of direction in (-180, 180]; positive is clockwise (to the right). */
function deltaDeg(from: number, to: number): number {
  let d = (to - from + 540) % 360;
  d -= 180;
  return d === -180 ? 180 : d;
}

function markingPoints(spans: readonly MarkingSpan[]): DecisionPoint[] {
  const sorted = spans
    .filter((s) => Number.isFinite(s.fromM) && s.fromM >= 0)
    .sort((a, b) => a.fromM - b.fromM);
  const points: DecisionPoint[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1] as MarkingSpan;
    const cur = sorted[i] as MarkingSpan;
    // A change to a marking that is unknown cannot be announced: nothing is invented.
    if (isUnknown(cur.marking) || sameMarking(prev.marking, cur.marking)) continue;
    points.push({ kind: 'marking', alongM: cur.fromM, marking: cur.marking });
  }
  return points;
}

function turnPoints(route: Route): DecisionPoint[] {
  const turns: DecisionPoint[] = [];
  let partStartM = 0;
  for (const part of route.parts) {
    const along: number[] = [0];
    for (let i = 1; i < part.length; i += 1) {
      const a = part[i - 1] as Position;
      const b = part[i] as Position;
      along.push((along[i - 1] as number) + haversineM(a[0] as number, a[1] as number, b[0] as number, b[1] as number));
    }
    const candidates: { alongM: number; delta: number }[] = [];
    for (let i = 1; i < part.length - 1; i += 1) {
      const here = along[i] as number;
      let j = i - 1;
      while (j > 0 && here - (along[j] as number) < ARM_M) j -= 1;
      let k = i + 1;
      while (k < part.length - 1 && (along[k] as number) - here < ARM_M) k += 1;
      const pi = part[i] as Position;
      const pj = part[j] as Position;
      const pk = part[k] as Position;
      if (pi[0] === pj[0] && pi[1] === pj[1]) continue;
      if (pi[0] === pk[0] && pi[1] === pk[1]) continue;
      const delta = deltaDeg(bearingDeg(pj, pi), bearingDeg(pi, pk));
      if (Math.abs(delta) > TURN_MIN_DEG) candidates.push({ alongM: partStartM + here, delta });
    }
    // One decision point per bend: the sharpest vertex of each group of neighbours.
    const groups: { alongM: number; delta: number }[][] = [];
    for (const c of candidates) {
      const last = groups[groups.length - 1];
      const tail = last?.[last.length - 1];
      if (last && tail && c.alongM - tail.alongM <= CLUSTER_M) last.push(c);
      else groups.push([c]);
    }
    // The straight stretch is measured from the start of the part or from the previous turn.
    let lastEventM = partStartM;
    for (const group of groups) {
      const best = group.reduce((a, b) => (Math.abs(b.delta) > Math.abs(a.delta) ? b : a));
      if (best.alongM - lastEventM < STRAIGHT_MIN_M) continue;
      turns.push({
        kind: 'turn',
        alongM: best.alongM,
        direction: best.delta > 0 ? 'right' : 'left',
        angleDeg: Math.round(Math.abs(best.delta)),
      });
      lastEventM = best.alongM;
    }
    partStartM += along[along.length - 1] as number;
  }
  return turns;
}

/**
 * The points where the next instruction is needed, sorted by distance along the route: a change
 * of the marked trail (from `markingSpans`) or a turn of more than 45 degrees after a straight
 * stretch of at least 50 m. A gap between two parts of the route is never crossed by a turn.
 */
export function decisionPoints(route: Route, markingSpans: readonly MarkingSpan[] = []): DecisionPoint[] {
  return [...markingPoints(markingSpans), ...turnPoints(route)].sort((a, b) => a.alongM - b.alongM);
}
