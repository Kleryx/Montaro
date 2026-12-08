import { LANDMARK_CATEGORIES, type LandmarkPoi } from '@montaro/geo';
import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const NEARBY_RADIUS_M = 5000;

const nearbySchema = z.object({
  items: z.array(
    z.object({
      category: z.string(),
      name: z.string().nullable(),
      ele_m: z.number().nullable(),
      geometry: z.object({
        type: z.literal('Point'),
        coordinates: z.tuple([z.number(), z.number()]),
      }),
    }),
  ),
});

/** Named landmarks within 5 km, from `GET /api/v1/pois/nearby`. Rejects on any failure. */
export async function fetchLandmarks(
  { lon, lat }: { lon: number; lat: number },
  signal?: AbortSignal,
): Promise<LandmarkPoi[]> {
  const query = new URLSearchParams({
    lon: String(lon),
    lat: String(lat),
    radius_m: String(NEARBY_RADIUS_M),
    categories: LANDMARK_CATEGORIES.join(','),
  });
  const page = await apiFetch(`/api/v1/pois/nearby?${query.toString()}`, {
    schema: nearbySchema,
    signal,
  });
  return page.items.map((item) => ({
    name: item.name,
    category: item.category,
    lon: item.geometry.coordinates[0],
    lat: item.geometry.coordinates[1],
    ele_m: item.ele_m,
  }));
}
