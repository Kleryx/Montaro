/** Elevation along the route, and the ascent between two points of it. A missing elevation stays unknown. */
import type { Route } from './geometry';

export interface ElevationProfile {
  /** Distances along the profile, ascending (metres). */
  distancesM: readonly number[];
  /** Elevation at each distance; `null` is unknown. */
  elevationsM: readonly (number | null)[];
}

/** The profile from the elevations stored in the geometry (`[lon, lat, ele]`); `null` when there are fewer than two. */
export function profileFromRoute(route: Route): ElevationProfile | null {
  const distancesM: number[] = [];
  const elevationsM: (number | null)[] = [];
  let known = 0;
  let segIndex = 0;
  for (const part of route.parts) {
    const firstSeg = route.segments[segIndex];
    let along = firstSeg ? firstSeg.startM : 0;
    for (let i = 0; i < part.length; i += 1) {
      if (i > 0) {
        const seg = route.segments[segIndex];
        segIndex += 1;
        if (seg) along = seg.startM + seg.lengthM;
      }
      const ele = (part[i] as readonly number[])[2];
      const value = typeof ele === 'number' && Number.isFinite(ele) ? ele : null;
      if (value !== null) known += 1;
      distancesM.push(along);
      elevationsM.push(value);
    }
  }
  return known >= 2 ? { distancesM, elevationsM } : null;
}

function elevationAt(
  points: readonly { d: number; e: number }[],
  d: number,
): number {
  const first = points[0] as { d: number; e: number };
  const last = points[points.length - 1] as { d: number; e: number };
  if (d <= first.d) return first.e;
  if (d >= last.d) return last.e;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((points[mid] as { d: number }).d <= d) lo = mid;
    else hi = mid;
  }
  const a = points[lo] as { d: number; e: number };
  const b = points[hi] as { d: number; e: number };
  return b.d === a.d ? a.e : a.e + ((b.e - a.e) * (d - a.d)) / (b.d - a.d);
}

/**
 * Total ascent (metres) between two distances along the route, from the profile. The profile's
 * own distance axis is scaled to the route length. `null` when the profile has fewer than two
 * known elevations.
 */
export function ascentBetween(
  profile: ElevationProfile | null,
  routeLengthM: number,
  fromM: number,
  toM: number,
): number | null {
  if (!profile) return null;
  const points: { d: number; e: number }[] = [];
  profile.distancesM.forEach((d, i) => {
    const e = profile.elevationsM[i];
    if (typeof e === 'number' && Number.isFinite(e)) points.push({ d, e });
  });
  if (points.length < 2) return null;
  const last = profile.distancesM[profile.distancesM.length - 1] ?? 0;
  const scale = routeLengthM > 0 && last > 0 ? last / routeLengthM : 1;
  const from = Math.max(0, Math.min(fromM, toM)) * scale;
  const to = Math.max(0, Math.max(fromM, toM)) * scale;
  const samples: number[] = [elevationAt(points, from)];
  for (const p of points) if (p.d > from && p.d < to) samples.push(p.e);
  samples.push(elevationAt(points, to));
  let ascent = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const delta = (samples[i] as number) - (samples[i - 1] as number);
    if (delta > 0) ascent += delta;
  }
  return ascent;
}
