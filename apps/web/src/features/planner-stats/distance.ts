/** Distances along a route, computed on the client from its coordinates. */

type Coordinate = readonly number[];

const EARTH_RADIUS_M = 6_371_008.8;

/** Great-circle distance in metres between two `[lon, lat]` positions (haversine). */
export function haversine(a: Coordinate, b: Coordinate): number {
  const rad = Math.PI / 180;
  const dLat = ((b[1] ?? 0) - (a[1] ?? 0)) * rad;
  const dLon = ((b[0] ?? 0) - (a[0] ?? 0)) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a[1] ?? 0) * rad) * Math.cos((b[1] ?? 0) * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Metres from the start to each coordinate; the first is 0. */
export function cumulativeDistances(coordinates: readonly Coordinate[]): number[] {
  const out: number[] = [];
  let total = 0;
  coordinates.forEach((coordinate, index) => {
    const previous = coordinates[index - 1];
    if (previous) total += haversine(previous, coordinate);
    out.push(total);
  });
  return out;
}

/** The elevation of a 3D coordinate, or `null` when it has none. */
export function elevationOf(coordinate: Coordinate): number | null {
  const value = coordinate[2];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
