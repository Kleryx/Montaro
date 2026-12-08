import type { LatLon } from '@montaro/geo';

import type { TrailDetail } from '@/features/trail-page/api';

/** The start of the trail as a point, or null when the API does not know it. */
export function startPoint(trail: TrailDetail): LatLon | null {
  const start = trail.start;
  if (!start || start.type !== 'Point' || !Array.isArray(start.coordinates)) return null;
  const [lon, lat] = start.coordinates as unknown[];
  if (typeof lon !== 'number' || typeof lat !== 'number') return null;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return { lat, lon };
}

export const CARD_POI_CATEGORIES = [
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'spring',
  'drinking_water',
] as const;
export type CardPoiCategory = (typeof CARD_POI_CATEGORIES)[number];

/** Maximum places on the card, so that it stays on one A6 page. */
export const MAX_CARD_POIS = 6;

export function isCardCategory(category: string): category is CardPoiCategory {
  return (CARD_POI_CATEGORIES as readonly string[]).includes(category);
}
