import type { SummitLeg } from './api';

type Coord = readonly number[];

function haversine(a: Coord, b: Coord): number {
  const rad = Math.PI / 180;
  const dLat = ((b[1] as number) - (a[1] as number)) * rad;
  const dLon = ((b[0] as number) - (a[0] as number)) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a[1] as number) * rad) * Math.cos((b[1] as number) * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(h));
}

/**
 * The ascent's line cut into one piece per marked trail it follows, by the legs' lengths. The
 * last piece takes whatever is left, so rounding never drops the end of the line.
 */
export function splitByLegs(coords: readonly Coord[], legs: readonly SummitLeg[]): Coord[][] {
  if (legs.length <= 1) return [coords.slice()];
  const pieces: Coord[][] = [];
  let leg = 0;
  let boundary = legs[0]?.length_m ?? Infinity;
  let walked = 0;
  let current: Coord[] = [coords[0] as Coord];
  for (let i = 1; i < coords.length; i += 1) {
    const point = coords[i] as Coord;
    walked += haversine(coords[i - 1] as Coord, point);
    current.push(point);
    if (walked >= boundary && leg < legs.length - 1) {
      pieces.push(current);
      current = [point];
      leg += 1;
      boundary += legs[leg]?.length_m ?? 0;
    }
  }
  pieces.push(current);
  return pieces;
}
