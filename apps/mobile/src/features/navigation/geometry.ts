/** Pure route geometry: distances along the route and the projection of a position onto it. */

const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

/** Search window (metres) around the previous progress, so out-and-back stretches do not make the position jump. */
export const WINDOW_M = 500;

export type Position = readonly number[];

export interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Distance along the route at the start of the segment. */
  startM: number;
  lengthM: number;
  cosLat: number;
}

export interface Route {
  /** The parts as given (a gap between parts is never joined). */
  parts: Position[][];
  segments: Segment[];
  totalM: number;
}

export interface Projection {
  /** Distance along the route of the nearest point. */
  alongM: number;
  /** Distance from the position to that point. */
  offsetM: number;
}

export function haversineM(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Builds the route from one or more lines (`[lon, lat, ele?]`). Distance only counts along the
 * lines: the empty space between two parts adds nothing, and nothing is projected onto it.
 */
export function buildRoute(parts: readonly (readonly Position[])[]): Route {
  const segments: Segment[] = [];
  const kept: Position[][] = [];
  let total = 0;
  for (const part of parts) {
    const valid = part.filter(
      (p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]),
    );
    if (valid.length < 2) continue;
    kept.push(valid.map((p) => [...p]));
    for (let i = 1; i < valid.length; i += 1) {
      const a = valid[i - 1] as Position;
      const b = valid[i] as Position;
      const ax = a[0] as number;
      const ay = a[1] as number;
      const bx = b[0] as number;
      const by = b[1] as number;
      const lengthM = haversineM(ax, ay, bx, by);
      segments.push({ ax, ay, bx, by, startM: total, lengthM, cosLat: Math.cos(ay * RAD) });
      total += lengthM;
    }
  }
  return { parts: kept, segments, totalM: total };
}

function projectOnSegment(seg: Segment, lon: number, lat: number): Projection {
  const k = RAD * EARTH_RADIUS_M;
  const bx = (seg.bx - seg.ax) * k * seg.cosLat;
  const by = (seg.by - seg.ay) * k;
  const px = (lon - seg.ax) * k * seg.cosLat;
  const py = (lat - seg.ay) * k;
  const len2 = bx * bx + by * by;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return {
    alongM: seg.startM + t * seg.lengthM,
    offsetM: Math.hypot(px - t * bx, py - t * by),
  };
}

/**
 * Projects a position on the route. With a previous progress, only the stretch within
 * `windowM` of it is searched; without one (first fix), the whole route is. `null` when the
 * route has no segments.
 */
export function projectOnRoute(
  route: Route,
  lon: number,
  lat: number,
  previousAlongM: number | null = null,
  windowM: number = WINDOW_M,
): Projection | null {
  if (route.segments.length === 0) return null;
  const windowed =
    previousAlongM === null
      ? route.segments
      : route.segments.filter(
          (s) => s.startM + s.lengthM >= previousAlongM - windowM && s.startM <= previousAlongM + windowM,
        );
  const candidates = windowed.length > 0 ? windowed : route.segments;
  let best: Projection | null = null;
  for (const seg of candidates) {
    const hit = projectOnSegment(seg, lon, lat);
    if (best === null) {
      best = hit;
      continue;
    }
    const closer = hit.offsetM < best.offsetM - 1;
    const tie =
      Math.abs(hit.offsetM - best.offsetM) <= 1 &&
      previousAlongM !== null &&
      Math.abs(hit.alongM - previousAlongM) < Math.abs(best.alongM - previousAlongM);
    if (closer || tie) best = hit;
  }
  return best;
}
