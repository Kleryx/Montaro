import type { Waypoint } from './types';

/** Marker text: A for the first point, B for the last, the position for the ones between. */
export function markerLabel(index: number, total: number): string {
  if (index === 0) return 'A';
  if (index === total - 1) return 'B';
  return String(index);
}

export function formatCoordinates(point: Pick<Waypoint, 'lon' | 'lat'>): string {
  return `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`;
}

const NUMBER = /^[+-]?\d+(?:\.\d+)?$/;

/** Why a text is not a point: it is not two numbers, or the numbers are not on the Earth. */
export type CoordinatesProblem = 'format' | 'range';

/** Parses "45.4012, 25.4563" (latitude, longitude); says what is wrong when it is not a point. */
export function parseCoordinates(
  text: string,
): { lat: number; lon: number } | CoordinatesProblem {
  const parts = text
    .trim()
    .split(/\s*[,;]\s*|\s+/)
    .filter((part) => part !== '');
  if (parts.length !== 2) return 'format';
  const [lat, lon] = parts as [string, string];
  if (!NUMBER.test(lat) || !NUMBER.test(lon)) return 'format';
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return 'range';
  return { lat: latitude, lon: longitude };
}
