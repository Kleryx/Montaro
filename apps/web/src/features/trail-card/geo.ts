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
export const MAX_CARD_POIS = 4;

export function isCardCategory(category: string): category is CardPoiCategory {
  return (CARD_POI_CATEGORIES as readonly string[]).includes(category);
}

const TILE_SIZE = 512;
const MIN_FIT_ZOOM = 8;
const MAX_FIT_ZOOM = 15;

function mercatorY(lat: number): number {
  const sin = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
}

function latFromMercatorY(y: number): number {
  return (180 / Math.PI) * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * y));
}

/** `[west, south, east, north]` of the trail: the API bbox, else computed from the line. */
export function trailBounds(trail: TrailDetail): [number, number, number, number] | null {
  if (trail.bbox && trail.bbox.length >= 4) {
    const [west, south, east, north] = trail.bbox as [number, number, number, number];
    if ([west, south, east, north].every(Number.isFinite)) return [west, south, east, north];
  }
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const part of trail.geometry?.coordinates ?? []) {
    for (const c of part) {
      const lon = c[0];
      const lat = c[1];
      if (typeof lon !== 'number' || typeof lat !== 'number') continue;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  }
  return west === Infinity ? null : [west, south, east, north];
}

/** The centre and the zoom at which `bounds` fit in a `width` x `height` px map with `padding`. */
export function fitView(
  bounds: readonly [number, number, number, number],
  width: number,
  height: number,
  padding: number,
): { center: [number, number]; zoom: number } {
  const [west, south, east, north] = bounds;
  const spanX = (east - west) / 360;
  const yNorth = mercatorY(north);
  const ySouth = mercatorY(south);
  const spanY = ySouth - yNorth;
  const availableX = Math.max(1, width - 2 * padding);
  const availableY = Math.max(1, height - 2 * padding);
  const zoomX = spanX > 0 ? Math.log2(availableX / (TILE_SIZE * spanX)) : MAX_FIT_ZOOM;
  const zoomY = spanY > 0 ? Math.log2(availableY / (TILE_SIZE * spanY)) : MAX_FIT_ZOOM;
  const zoom = Math.min(MAX_FIT_ZOOM, Math.max(MIN_FIT_ZOOM, Math.min(zoomX, zoomY)));
  return {
    center: [(west + east) / 2, latFromMercatorY((yNorth + ySouth) / 2)],
    zoom,
  };
}
