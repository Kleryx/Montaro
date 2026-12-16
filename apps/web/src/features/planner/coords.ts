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
