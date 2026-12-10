import type { TrailDetail } from '@/features/trail-page/api';

export const METRICS = ['length', 'ascent', 'duration', 'maxEle'] as const;
export type MetricKey = (typeof METRICS)[number];

/** The value of a metric in SI units, or `null` when it is unknown. */
export function metricValue(trail: TrailDetail, key: MetricKey): number | null {
  switch (key) {
    case 'length':
      return trail.length_m;
    case 'ascent':
      return trail.ascent_m;
    case 'duration':
      return trail.duration_s;
    case 'maxEle':
      return trail.max_ele_m;
  }
}

/** The `[lon, lat]` of the trail's start, or `null` when the API does not give one. */
export function startOf(trail: TrailDetail): [number, number] | null {
  const start = trail.start;
  if (!start || start.type !== 'Point' || !Array.isArray(start.coordinates)) return null;
  const [lon, lat] = start.coordinates as unknown[];
  return typeof lon === 'number' && typeof lat === 'number' ? [lon, lat] : null;
}

/** Straight-line distance in metres between two `[lon, lat]` points (haversine). */
export function straightLineMeters(a: readonly [number, number], b: readonly [number, number]) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
