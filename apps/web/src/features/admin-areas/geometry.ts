import {
  insideCoverage,
  isValidPosition,
  type Position,
  selfIntersects,
} from '../admin-alerts/geometry';

import type { Geometry } from './schemas';

export { insideCoverage, isValidPosition, type Position };

export const MIN_POINTS = 3;

function signedArea(points: readonly Position[]): number {
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length] as Position;
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return sum / 2;
}

/** Why `points` do not make an outline, or `null` when they do. */
export function outlineError(
  points: readonly Position[],
): 'tooFewPoints' | 'duplicate' | 'selfIntersecting' | null {
  if (points.length < MIN_POINTS) return 'tooFewPoints';
  if (new Set(points.map((p) => p.join(','))).size < MIN_POINTS) return 'duplicate';
  if (selfIntersects(points) || signedArea(points) === 0) return 'selfIntersecting';
  return null;
}

/**
 * The MultiPolygon for a drawing, or `null` while it is incomplete or invalid.
 * RFC 7946: the exterior ring runs counter-clockwise and ends where it starts.
 */
export function buildMultiPolygon(points: readonly Position[]): Geometry | null {
  if (outlineError(points) !== null) return null;
  const ring = signedArea(points) < 0 ? [...points].reverse() : [...points];
  const closed = [...ring, ring[0] as Position].map((p) => [p[0], p[1]]);
  return { type: 'MultiPolygon', coordinates: [[closed]] };
}

function isPosition(value: unknown): value is Position {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  );
}

/**
 * The drawing behind a stored outline, or `null` when it has several parts or holes
 * (those cannot be edited point by point here).
 */
export function pointsFromGeometry(geometry: Geometry): Position[] | null {
  const c = geometry.coordinates;
  if (geometry.type !== 'MultiPolygon' || !Array.isArray(c) || c.length !== 1) return null;
  const polygon: unknown = c[0];
  if (!Array.isArray(polygon) || polygon.length !== 1) return null;
  const ring: unknown = polygon[0];
  if (!Array.isArray(ring) || ring.length < MIN_POINTS + 1 || !ring.every(isPosition)) return null;
  return ring.slice(0, -1).map((p): Position => [p[0], p[1]]);
}

/** Every position of a geometry, whatever its nesting. */
export function positionsOf(geometry: Geometry): Position[] {
  const out: Position[] = [];
  const walk = (node: unknown) => {
    if (isPosition(node)) out.push([node[0], node[1]]);
    else if (Array.isArray(node)) node.forEach(walk);
  };
  walk(geometry.coordinates);
  return out;
}

export function samePoints(a: readonly Position[], b: readonly Position[]): boolean {
  return a.length === b.length && a.every((p, i) => p[0] === b[i]?.[0] && p[1] === b[i]?.[1]);
}
