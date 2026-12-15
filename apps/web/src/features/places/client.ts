import { apiFetch } from '@/lib/api';

import { type Place, type PlaceTrails, placeSchema, placeTrailsSchema } from './schemas';

export const placeKey = (id: string) => ['places', id] as const;

export function fetchPlace(id: string, signal?: AbortSignal): Promise<Place> {
  return apiFetch(`/api/v1/pois/${encodeURIComponent(id)}`, { schema: placeSchema, signal });
}

export const placeTrailsKey = (id: string, radiusM: number) =>
  ['places', id, 'trails', radiusM] as const;

export function fetchPlaceTrails(
  id: string,
  radiusM: number,
  signal?: AbortSignal,
): Promise<PlaceTrails> {
  return apiFetch(`/api/v1/pois/${encodeURIComponent(id)}/trails?radius_m=${radiusM}`, {
    schema: placeTrailsSchema,
    signal,
  });
}
