import { COVERAGE_BBOX, type Geometry } from './schemas';

export type DrawMode = 'point' | 'line' | 'polygon';
/** GeoJSON position: `[longitude, latitude]`. */
export type Position = [number, number];

export const MIN_POINTS: Record<DrawMode, number> = { point: 1, line: 2, polygon: 3 };

export function isValidPosition(lon: number, lat: number): boolean {
  return (
    Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90
  );
}

export function insideCoverage([lon, lat]: Position): boolean {
  const [west, south, east, north] = COVERAGE_BBOX;
  return lon >= west && lon <= east && lat >= south && lat <= north;
}

function cross(o: Position, a: Position, b: Position): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function segmentsCross(a: Position, b: Position, c: Position, d: Position): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Whether a polygon ring made of `points` (not repeated at the end) crosses itself. */
export function selfIntersects(points: readonly Position[]): boolean {
  const count = points.length;
  for (let i = 0; i < count; i += 1) {
    const a = points[i] as Position;
    const b = points[(i + 1) % count] as Position;
    for (let j = i + 1; j < count; j += 1) {
      if (j === i + 1 || (i === 0 && j === count - 1)) continue;
      const c = points[j] as Position;
      const d = points[(j + 1) % count] as Position;
      if (segmentsCross(a, b, c, d)) return true;
    }
  }
  return false;
}

function signedArea(points: readonly Position[]): number {
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length] as Position;
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return sum / 2;
}

/** Why `points` do not make a geometry of this kind, or `null` when they do. */
export function drawError(
  mode: DrawMode,
  points: readonly Position[],
): 'tooFewPoints' | 'selfIntersecting' | 'duplicate' | null {
  if (points.length < MIN_POINTS[mode]) return 'tooFewPoints';
  if (mode === 'polygon') {
    const unique = new Set(points.map((p) => p.join(',')));
    if (unique.size < 3) return 'duplicate';
    if (selfIntersects(points) || signedArea(points) === 0) return 'selfIntersecting';
  }
  if (mode === 'line' && new Set(points.map((p) => p.join(','))).size < 2) return 'duplicate';
  return null;
}

/** The GeoJSON geometry for a drawing, or `null` while it is incomplete or invalid. */
export function buildGeometry(mode: DrawMode, points: readonly Position[]): Geometry | null {
  if (drawError(mode, points) !== null) return null;
  if (mode === 'point') return { type: 'Point', coordinates: points[0] };
  if (mode === 'line') return { type: 'LineString', coordinates: points.map((p) => [...p]) };
  // RFC 7946: the exterior ring runs counter-clockwise and ends where it starts.
  const ring = signedArea(points) < 0 ? [...points].reverse() : [...points];
  return { type: 'Polygon', coordinates: [[...ring, ring[0] as Position].map((p) => [...p])] };
}

/** The drawing behind a stored geometry, or `null` for kinds the editor cannot draw. */
export function draftFromGeometry(
  geometry: Geometry,
): { mode: DrawMode; points: Position[] } | null {
  const c = geometry.coordinates;
  if (geometry.type === 'Point' && isPosition(c)) return { mode: 'point', points: [c] };
  if (geometry.type === 'LineString' && isPositions(c)) return { mode: 'line', points: c };
  if (geometry.type === 'Polygon' && Array.isArray(c) && c.length === 1 && isPositions(c[0])) {
    return { mode: 'polygon', points: c[0].slice(0, -1) };
  }
  return null;
}

function isPosition(value: unknown): value is Position {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number'
  );
}

function isPositions(value: unknown): value is Position[] {
  return Array.isArray(value) && value.every(isPosition);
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

function inRing(point: Position, ring: readonly Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i] as Position;
    const b = ring[j] as Position;
    if (
      a[1] > point[1] !== b[1] > point[1] &&
      point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function polygonsOf(area: Geometry): Position[][][] {
  const c = area.coordinates;
  if (area.type === 'Polygon' && Array.isArray(c)) return [c as Position[][]];
  if (area.type === 'MultiPolygon' && Array.isArray(c)) return c as Position[][][];
  return [];
}

export function insideArea(point: Position, area: Geometry): boolean {
  return polygonsOf(area).some(
    ([outer, ...holes]) =>
      outer !== undefined && inRing(point, outer) && !holes.some((hole) => inRing(point, hole)),
  );
}

/**
 * Whether a drawing leaves the area: some vertex lies outside it. Only vertices are tested, so an
 * edge that bulges out between two inside vertices is not noticed here; the API checks the whole
 * shape when saving.
 */
export function leavesArea(drawing: Geometry, area: Geometry): boolean {
  return positionsOf(drawing).some((p) => !insideArea(p, area));
}
