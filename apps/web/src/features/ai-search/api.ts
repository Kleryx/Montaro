import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import { trailSummarySchema } from '../explore/api';

export const MIN_QUERY = 3;
export const MAX_QUERY = 300;

/** The filters the API returns: the parameters of `GET /api/v1/trails`, plus the resolved area. */
export const aiFiltersSchema = z.object({
  activity: z.string().optional(),
  length_min: z.number().nullable().optional(),
  length_max: z.number().nullable().optional(),
  ascent_min: z.number().nullable().optional(),
  ascent_max: z.number().nullable().optional(),
  duration_max: z.number().nullable().optional(),
  effort: z.array(z.number()).nullable().optional(),
  sac_max: z.string().nullable().optional(),
  marking_shape: z.array(z.string()).nullable().optional(),
  marking_color: z.array(z.string()).nullable().optional(),
  loop: z.boolean().nullable().optional(),
  has_hut: z.boolean().nullable().optional(),
  has_water: z.boolean().nullable().optional(),
  sort: z.string().nullable().optional(),
  area_name: z.string().nullable().optional(),
  area_id: z.string().nullable().optional(),
});
export type AiFilters = z.infer<typeof aiFiltersSchema>;

export const aiSearchResponseSchema = z.object({
  filters: aiFiltersSchema,
  chips: z.array(z.object({ field: z.string(), value: z.unknown() })),
  unsupported: z.array(z.string()),
  results: z.object({
    items: z.array(trailSummarySchema),
    next_cursor: z.string().nullable(),
  }),
  provider: z.string(),
  model: z.string(),
});
export type AiSearchResponse = z.infer<typeof aiSearchResponseSchema>;

export function fetchAiSearch(query: string, locale: 'ro' | 'en'): Promise<AiSearchResponse> {
  return apiFetch('/api/v1/ai-search', {
    method: 'POST',
    body: { query, locale },
    schema: aiSearchResponseSchema,
  });
}
