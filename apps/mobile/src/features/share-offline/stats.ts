import type { LonLat } from './polyline';

const EARTH_RADIUS_M = 6371008.8;

function haversine(a: LonLat, b: LonLat): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length in metres, computed on the phone. Parts are not joined across gaps. */
export function lengthM(lines: readonly (readonly LonLat[])[]): number {
  let total = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) total += haversine(line[i - 1]!, line[i]!);
  }
  return total;
}

export function boundsOfLines(
  lines: readonly (readonly LonLat[])[],
): [number, number, number, number] | null {
  let box: [number, number, number, number] | null = null;
  for (const line of lines) {
    for (const [lon, lat] of line) {
      box = box
        ? [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)]
        : [lon, lat, lon, lat];
    }
  }
  return box;
}
