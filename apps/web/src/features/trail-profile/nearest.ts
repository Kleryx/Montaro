type Position = readonly number[];

const RAD = Math.PI / 180;
const EARTH_M = 6_371_008.8;

export function haversine(a: Position, b: Position): number {
  const dLat = ((b[1] as number) - (a[1] as number)) * RAD;
  const dLon = ((b[0] as number) - (a[0] as number)) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a[1] as number) * RAD) * Math.cos((b[1] as number) * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.sqrt(h));
}

/** Length of every part, summed; gaps between parts are not counted (as in `pointAtDistance`). */
export function totalLength(parts: readonly (readonly Position[])[]): number {
  let total = 0;
  for (const part of parts) {
    for (let i = 1; i < part.length; i += 1)
      total += haversine(part[i - 1] as Position, part[i] as Position);
  }
  return total;
}

/** The length of every segment of every part, computed once per geometry (the hover is hot). */
const segmentLengths = new WeakMap<object, Float64Array[]>();

function lengthsOf(parts: readonly (readonly Position[])[]): Float64Array[] {
  let cached = segmentLengths.get(parts);
  if (!cached) {
    cached = parts.map((part) => {
      const lengths = new Float64Array(Math.max(0, part.length - 1));
      for (let i = 1; i < part.length; i += 1)
        lengths[i - 1] = haversine(part[i - 1] as Position, part[i] as Position);
      return lengths;
    });
    segmentLengths.set(parts, cached);
  }
  return cached;
}

/**
 * The distance along the trail (parts walked in order, gaps skipped) of the point of the line
 * closest to `lngLat`. Used to move the profile cursor when the pointer is over the trail on the map.
 */
export function nearestDistanceAlong(
  parts: readonly (readonly Position[])[],
  lngLat: readonly [number, number],
): number | null {
  let walked = 0;
  let best: { score: number; distance: number } | null = null;
  const cosLat = Math.cos(lngLat[1] * RAD);
  const lengths = lengthsOf(parts);
  for (const [partIndex, part] of parts.entries()) {
    const partLengths = lengths[partIndex] as Float64Array;
    for (let i = 1; i < part.length; i += 1) {
      const a = part[i - 1] as Position;
      const b = part[i] as Position;
      const length = partLengths[i - 1] as number;
      // Local planar projection (degrees scaled by cos(lat)); fine for segments of tens of metres.
      const ax = (a[0] as number) * cosLat;
      const ay = a[1] as number;
      const dx = (b[0] as number) * cosLat - ax;
      const dy = (b[1] as number) - ay;
      const px = lngLat[0] * cosLat - ax;
      const py = lngLat[1] - ay;
      const denom = dx * dx + dy * dy;
      const f = denom === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / denom));
      const score = (px - f * dx) ** 2 + (py - f * dy) ** 2;
      if (best === null || score < best.score) best = { score, distance: walked + f * length };
      walked += length;
    }
  }
  return best === null ? null : best.distance;
}
