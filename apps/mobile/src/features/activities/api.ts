/** The activities API (contract of #139): the list is summaries, the detail has the simplified geometry only. */
import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const ACTIVITIES_PATH = '/api/v1/activities';
export const PAGE_SIZE = 50;

export const summarySchema = z.object({
  id: z.string(),
  // Not part of the contract today; used for matching when the API sends it.
  client_id: z.string().nullish(),
  name: z.string(),
  type: z.string(),
  started_at: z.string(),
  distance_m: z.number().nullable(),
  moving_time_s: z.number().nullable(),
  elapsed_time_s: z.number().nullable(),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
  max_ele_m: z.number().nullable(),
  visibility: z.string(),
  source: z.string(),
});
export type ActivitySummary = z.infer<typeof summarySchema>;

const pageSchema = z.object({
  items: z.array(summarySchema),
  next_cursor: z.string().nullish(),
});
export type ActivitiesPage = z.infer<typeof pageSchema>;

export const detailSchema = summarySchema.extend({
  geometry: z.object({
    type: z.literal('LineString'),
    coordinates: z.array(z.array(z.number())),
  }),
  profile: z.object({
    distances_m: z.array(z.number()),
    elevations_m: z.array(z.number().nullable()),
  }),
  splits: z.array(
    z.object({ km: z.number(), duration_s: z.number(), ascent_m: z.number().nullable() }),
  ),
  elevation_source: z.string().nullish(),
  notes: z.string().nullish(),
});
export type ActivityDetailData = z.infer<typeof detailSchema>;

export function fetchActivitiesPage(
  cursor: string | null,
  signal?: AbortSignal,
): Promise<ActivitiesPage> {
  const query = cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`;
  return apiFetch(`${ACTIVITIES_PATH}?limit=${PAGE_SIZE}${query}`, { schema: pageSchema, signal });
}

export function fetchActivityDetail(id: string, signal?: AbortSignal): Promise<ActivityDetailData> {
  return apiFetch(`${ACTIVITIES_PATH}/${encodeURIComponent(id)}`, { schema: detailSchema, signal });
}
