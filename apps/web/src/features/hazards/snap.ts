import type { Position } from './pick';

/** A trail's line: parts of `[lon, lat]` points (a GeoJSON MultiLineString's coordinates). */
export type TrailLine = readonly (readonly (readonly number[])[])[];

export interface Snapped {
  point: Position;
  /** How far the given place is from the trail, in metres. */
  distanceM: number;
}

const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LON = 111_320;

/**
 * The point of the trail closest to `place` (#1301), so a report on a trail page sits on the trail.
 * Flat projection around the place: plenty for the few kilometres around a trail.
 */
export function snapToLine(line: TrailLine, place: Position): Snapped | null {
  const [lon0, lat0] = place;
  const kx = M_PER_DEG_LON * Math.cos((lat0 * Math.PI) / 180);
  const ky = M_PER_DEG_LAT;
  let best: Snapped | null = null;
  for (const part of line) {
    for (let i = 0; i < part.length; i += 1) {
      const a = part[i];
      const b = part[i + 1] ?? a;
      if (!a || !b) continue;
      const [ax = 0, ay = 0] = a;
      const [bx = 0, by = 0] = b;
      const x1 = (ax - lon0) * kx;
      const y1 = (ay - lat0) * ky;
      const dx = (bx - ax) * kx;
      const dy = (by - ay) * ky;
      const length = dx * dx + dy * dy;
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / length));
      const x = x1 + t * dx;
      const y = y1 + t * dy;
      const distanceM = Math.hypot(x, y);
      if (!best || distanceM < best.distanceM) {
        best = { point: [lon0 + x / kx, lat0 + y / ky], distanceM };
      }
    }
  }
  return best;
}
