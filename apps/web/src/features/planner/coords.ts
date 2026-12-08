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

/** Parses "45.4012, 25.4563" (latitude, longitude); `null` when the text is not valid. */
export function parseCoordinates(text: string): { lat: number; lon: number } | null {
  const parts = text
    .trim()
    .split(/\s*[,;]\s*|\s+/)
    .filter((part) => part !== '');
  if (parts.length !== 2) return null;
  const [lat, lon] = parts as [string, string];
  if (!NUMBER.test(lat) || !NUMBER.test(lon)) return null;
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { lat: latitude, lon: longitude };
}
