import type { GpxTrack, ParseResult } from '@/features/planner-gpx/api';

/** Elevation changes smaller than this are GPS noise and are not counted as climbing. */
const CLIMB_THRESHOLD_M = 3;

/** Romania with a small margin: Montaro covers only Romania. */
const ROMANIA = { west: 20.2, south: 43.6, east: 29.8, north: 48.3 };

export interface LineStats {
  name: string | null;
  kind: 'track' | 'route';
  n: number;
  points: number;
  lengthM: number;
  /** `null` when the file has no elevation for every point of the line. */
  ascentM: number | null;
  descentM: number | null;
  minEleM: number | null;
  maxEleM: number | null;
}

/** Climb and descent with a small hysteresis, so GPS jitter does not add up. */
function climb(elevations: number[]): { ascent: number; descent: number } {
  let ascent = 0;
  let descent = 0;
  let ref = elevations[0] ?? 0;
  for (const ele of elevations.slice(1)) {
    const diff = ele - ref;
    if (diff >= CLIMB_THRESHOLD_M) {
      ascent += diff;
      ref = ele;
    } else if (diff <= -CLIMB_THRESHOLD_M) {
      descent -= diff;
      ref = ele;
    }
  }
  return { ascent: Math.round(ascent), descent: Math.round(descent) };
}

export function lineStats(line: GpxTrack, kind: 'track' | 'route', n: number): LineStats {
  const elevations = line.geometry.coordinates
    .map((c) => c[2])
    .filter((e): e is number => typeof e === 'number');
  const hasEle = elevations.length === line.geometry.coordinates.length && elevations.length > 1;
  const { ascent, descent } = hasEle ? climb(elevations) : { ascent: 0, descent: 0 };
  return {
    name: line.name,
    kind,
    n,
    points: line.points,
    lengthM: line.length_m,
    ascentM: hasEle ? ascent : null,
    descentM: hasEle ? descent : null,
    minEleM: hasEle ? Math.round(Math.min(...elevations)) : null,
    maxEleM: hasEle ? Math.round(Math.max(...elevations)) : null,
  };
}

/** Every coordinate of the file, lines and points together. */
export function allCoordinates(result: ParseResult): [number, number][] {
  const coords: [number, number][] = [];
  for (const line of [...result.tracks, ...result.routes]) {
    for (const [lon, lat] of line.geometry.coordinates) {
      if (lon !== undefined && lat !== undefined) coords.push([lon, lat]);
    }
  }
  for (const point of result.waypoints) coords.push([point.lon, point.lat]);
  return coords;
}

export function bounds(coords: [number, number][]): [number, number, number, number] | null {
  if (coords.length === 0) return null;
  let box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of coords) {
    box = [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)];
  }
  return box;
}

/** `inside`, `partly` (some points outside) or `outside` Romania. */
export function romaniaCoverage(coords: [number, number][]): 'inside' | 'partly' | 'outside' {
  const inside = coords.filter(
    ([lon, lat]) =>
      lon >= ROMANIA.west && lon <= ROMANIA.east && lat >= ROMANIA.south && lat <= ROMANIA.north,
  ).length;
  if (inside === coords.length) return 'inside';
  return inside === 0 ? 'outside' : 'partly';
}

/** What the file can be used for in Montaro. */
export function usage(result: ParseResult): 'activity' | 'plan' | 'pointsOnly' {
  if (result.tracks.length > 0) return 'activity';
  if (result.routes.length > 0) return 'plan';
  return 'pointsOnly';
}
