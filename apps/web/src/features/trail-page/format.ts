type FormatNumber = (value: number, options?: Intl.NumberFormatOptions) => string;

/** "9,8 km" / "850 m" in the active locale's number format. */
export function formatLength(meters: number, formatNumber: FormatNumber): string {
  if (Math.round(meters) < 1000) return `${formatNumber(Math.round(meters))} m`;
  const km = meters / 1000;
  const digits = km < 100 ? 1 : 0;
  return `${formatNumber(km, { minimumFractionDigits: digits, maximumFractionDigits: digits })} km`;
}

/** Whole hours and minutes, rounded to the nearest minute. */
export function splitDuration(seconds: number): { hours: number; minutes: number } {
  const total = Math.round(seconds / 60);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/**
 * The point `meters` along the trail, walking its parts in order. Gaps between parts are not
 * walked, because OpenStreetMap has no trail there. Past the end it returns the last point.
 */
export function pointAtDistance(
  parts: readonly (readonly (readonly number[])[])[],
  meters: number,
): [number, number] | null {
  let remaining = Math.max(0, meters);
  let end: [number, number] | null = null;
  for (const part of parts) {
    let previous: [number, number] | null = null;
    for (const coordinate of part) {
      if (coordinate.length < 2) continue;
      const here: [number, number] = [coordinate[0] as number, coordinate[1] as number];
      end = here;
      if (previous) {
        const segment = haversine(previous, here);
        if (segment > 0 && remaining <= segment) {
          const f = remaining / segment;
          return [
            previous[0] + (here[0] - previous[0]) * f,
            previous[1] + (here[1] - previous[1]) * f,
          ];
        }
        remaining -= segment;
      }
      previous = here;
    }
  }
  return end;
}

function haversine(a: readonly [number, number], b: readonly [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(h));
}
