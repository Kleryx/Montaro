import type { LngLatBoundsLike } from 'maplibre-gl';

/** Room around the country in the map's `maxBounds`, so the map can be panned a little past the border. */
export const BOUNDS_MARGIN_LON = 5;
export const BOUNDS_MARGIN_LAT = 3.5;

/**
 * The view that frames the whole country: the map opens on it, the "whole country" button goes back
 * to it, and the map cannot zoom out past it. `max_bounds` (from the map configuration) has a small
 * margin around the border, so the view is drawn in a little.
 */
export function countryViewBounds([west, south, east, north]: [number, number, number, number]): LngLatBoundsLike {
  return [west + 0.4, south + 0.15, east - 0.4, north - 0.15];
}
