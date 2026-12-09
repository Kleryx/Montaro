import { z } from 'zod';

import { trailSummarySchema } from '@/features/explore/api';
import { profileSchema, trailDetailSchema, type TrailDetail, type TrailProfile } from '@/features/trail/api';
import { API_URL, ApiError, apiFetch, getToken } from '@/lib/api';

export { trailSummarySchema };

export const EMERGENCY_RADIUS_M = 10_000;
export const EMERGENCY_CATEGORIES = [
  'mountain_rescue',
  'alpine_hut',
  'wilderness_hut',
  'shelter',
  'place',
] as const;

export const savedPageSchema = z.object({
  items: z.array(
    z.object({
      trail: trailSummarySchema.extend({ status: z.enum(['active', 'retired']).optional() }),
      saved_at: z.string(),
    }),
  ),
  next_cursor: z.string().nullable(),
});
export type SavedPage = z.infer<typeof savedPageSchema>;

export function fetchSavedPage(cursor: string | null, signal?: AbortSignal): Promise<SavedPage> {
  const query = cursor ? `?limit=50&cursor=${encodeURIComponent(cursor)}` : '?limit=50';
  return apiFetch(`/api/v1/me/saved-trails${query}`, { schema: savedPageSchema, signal });
}

const planSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  stats: z
    .object({
      length_m: z.number().nullable().optional(),
      ascent_m: z.number().nullable().optional(),
    })
    .partial()
    .optional(),
  updated_at: z.string().optional(),
});
export type PlanSummary = z.infer<typeof planSummarySchema>;

const planPageSchema = z.object({
  items: z.array(planSummarySchema),
  next_cursor: z.string().nullable(),
});

export function fetchPlanPage(cursor: string | null, signal?: AbortSignal) {
  const query = cursor ? `?limit=50&cursor=${encodeURIComponent(cursor)}` : '?limit=50';
  return apiFetch(`/api/v1/plans${query}`, { schema: planPageSchema, signal });
}

/** A full plan: the summary fields plus the route geometry (`LineString`). */
export const planSchema = planSummarySchema.extend({
  geometry: z.object({
    type: z.literal('LineString'),
    coordinates: z.array(z.array(z.number())),
  }),
});
export type Plan = z.infer<typeof planSchema>;

export function fetchPlan(id: string, signal?: AbortSignal): Promise<{ plan: Plan; json: string }> {
  return apiFetch(`/api/v1/plans/${encodeURIComponent(id)}`, {
    schema: z.unknown(),
    signal,
  }).then((raw) => ({ plan: planSchema.parse(raw), json: JSON.stringify(raw) }));
}

const poiItemSchema = z
  .object({
    id: z.string().optional(),
    category: z.string(),
    name: z.string().nullable().optional(),
    ele_m: z.number().nullable().optional(),
    geometry: z.object({
      type: z.literal('Point'),
      coordinates: z.tuple([z.number(), z.number()]).rest(z.number()),
    }),
  })
  .passthrough();
export type NearbyPoi = z.infer<typeof poiItemSchema>;

/** Emergency landmarks within 10 km of a point. */
export async function fetchEmergencyPois(
  lon: number,
  lat: number,
  signal?: AbortSignal,
): Promise<NearbyPoi[]> {
  const query =
    `lon=${lon}&lat=${lat}&radius_m=${EMERGENCY_RADIUS_M}` +
    `&categories=${EMERGENCY_CATEGORIES.join(',')}&limit=100`;
  const page = await apiFetch(`/api/v1/pois/nearby?${query}`, {
    schema: z.object({ items: z.array(poiItemSchema) }),
    signal,
  });
  return page.items;
}

export type TrailFetch =
  | { kind: 'ok'; trail: TrailDetail; json: string; etag: string | null }
  | { kind: 'same' }
  | { kind: 'retired' };

/**
 * The trail detail with its `ETag`, which changes when the trail data changes (`updated_at`).
 * With `ifNoneMatch` an unchanged trail answers `same`; a `410` means the trail was retired.
 */
export async function fetchTrailVersioned(
  slug: string,
  ifNoneMatch: string | null,
  signal?: AbortSignal,
): Promise<TrailFetch> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Client': 'mobile' };
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (ifNoneMatch) headers['If-None-Match'] = ifNoneMatch;
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/trails/${encodeURIComponent(slug)}`, {
      headers,
      signal,
    });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (response.status === 304) return { kind: 'same' };
  if (response.status === 410) return { kind: 'retired' };
  if (!response.ok) throw new ApiError('http_error', response.status, 'Request failed.');
  const text = await response.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new ApiError('invalid_response', response.status, 'Invalid response.');
  }
  const parsed = trailDetailSchema.safeParse(raw);
  if (!parsed.success) throw new ApiError('invalid_response', response.status, 'Invalid response.');
  return { kind: 'ok', trail: parsed.data, json: text, etag: response.headers.get('ETag') };
}

/** The elevation profile; `null` when the server has none (nothing is made up). */
export async function fetchProfileJson(
  slug: string,
  signal?: AbortSignal,
): Promise<{ profile: TrailProfile; json: string } | null> {
  try {
    const raw = await apiFetch(
      `/api/v1/trails/${encodeURIComponent(slug)}/profile?direction=forward`,
      { schema: z.unknown(), signal },
    );
    const profile = profileSchema.safeParse(raw);
    return profile.success ? { profile: profile.data, json: JSON.stringify(raw) } : null;
  } catch (error) {
    if (error instanceof ApiError && error.status !== 0) return null;
    throw error;
  }
}
