import type { LandmarkPoi } from '@montaro/geo';
import { z } from 'zod';

import { apiFetch } from '@/lib/api';
import { openAppDatabase, poisCache, type AppDatabase } from '@/db';

const geometry = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number(), z.number()]).rest(z.number()),
});

/** One place, as stored in `pois_cache.json` and as returned by `GET /api/v1/pois/nearby`. */
const poi = z.object({
  name: z.string().nullable().optional(),
  category: z.string(),
  ele_m: z.number().nullable().optional(),
  geometry,
});

const nearbyPage = z.object({ items: z.array(poi) });

function toLandmark(value: z.infer<typeof poi>): LandmarkPoi {
  return {
    name: value.name ?? null,
    category: value.category,
    lon: value.geometry.coordinates[0],
    lat: value.geometry.coordinates[1],
    ele_m: value.ele_m ?? null,
  };
}

let database: AppDatabase | null = null;

/** Places saved on the phone (`pois_cache`); works without any connection. */
export function loadCachedLandmarks(db: AppDatabase | null = null): LandmarkPoi[] {
  try {
    database = db ?? database ?? openAppDatabase();
    const rows = database.select({ json: poisCache.json }).from(poisCache).all();
    const landmarks: LandmarkPoi[] = [];
    for (const row of rows) {
      try {
        const parsed = poi.safeParse(JSON.parse(row.json));
        if (parsed.success) landmarks.push(toLandmark(parsed.data));
      } catch {
        // A damaged cache row is skipped; nothing is invented in its place.
      }
    }
    return landmarks;
  } catch {
    return [];
  }
}

export const NEARBY_RADIUS_M = 5000;
export const NEARBY_TIMEOUT_MS = 6000;

/** Places around a point from the API; only called while online, and its failure is not fatal. */
export async function fetchNearbyLandmarks(lat: number, lon: number): Promise<LandmarkPoi[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NEARBY_TIMEOUT_MS);
  try {
    const query = `lon=${lon}&lat=${lat}&radius_m=${NEARBY_RADIUS_M}&limit=50`;
    const page = await apiFetch(`/api/v1/pois/nearby?${query}`, {
      schema: nearbyPage,
      signal: controller.signal,
    });
    return page.items.map(toLandmark);
  } finally {
    clearTimeout(timer);
  }
}
