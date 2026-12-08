import { apiFetch } from '@/lib/api';

import { type Place, placeSchema } from './schemas';

export const placeKey = (id: string) => ['places', id] as const;

export function fetchPlace(id: string, signal?: AbortSignal): Promise<Place> {
  return apiFetch(`/api/v1/pois/${encodeURIComponent(id)}`, { schema: placeSchema, signal });
}
