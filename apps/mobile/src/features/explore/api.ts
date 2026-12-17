import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import { toQueryString, trailParams, type ExploreFilters, type Position } from './filters';

export const SUGGEST_DELAY_MS = 250;
export const SUGGEST_LIMIT = 8;
export const MIN_QUERY_LENGTH = 2;

const markingSchema = z.object({ shape: z.string(), color: z.string() });

export const suggestionSchema = z.object({
  type: z.enum(['trail', 'poi', 'area']),
  id: z.string(),
  slug: z.string().nullable().optional(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  marking: markingSchema.nullable().optional(),
  length_m: z.number().nullable().optional(),
  center: z.tuple([z.number(), z.number()]),
  score: z.number().optional(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

const searchSchema = z.object({ items: z.array(suggestionSchema) });

export const trailSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  from_name: z.string().nullable().optional(),
  to_name: z.string().nullable().optional(),
  ref: z.string().nullable().optional(),
  activity: z.string().optional(),
  marking: markingSchema.nullable().optional(),
  length_m: z.number().nullable().optional(),
  ascent_m: z.number().nullable().optional(),
  duration_s: z.number().nullable().optional(),
  effort: z.number().nullable().optional(),
  /** The trail's cover photo, as on the web's cards (#1483); null when it has none. */
  cover: z
    .object({ urls: z.record(z.string(), z.string()).optional(), alt_text: z.string().nullable().optional() })
    .passthrough()
    .nullable()
    .optional(),
  start: z
    .object({ type: z.string(), coordinates: z.array(z.number()) })
    .passthrough()
    .nullable()
    .optional(),
});
export type TrailSummary = z.infer<typeof trailSummarySchema>;

const trailPageSchema = z.object({
  items: z.array(trailSummarySchema),
  next_cursor: z.string().nullable().optional(),
  total_estimate: z.number().nullable().optional(),
});
export type TrailPage = z.infer<typeof trailPageSchema>;

/** `GET /api/v1/search`: suggestions for the search field (trails, places and areas). */
export async function fetchSuggestions(
  q: string,
  near: Position | null,
  signal?: AbortSignal,
): Promise<Suggestion[]> {
  const params: [string, string][] = [
    ['q', q.trim()],
    ['types', 'trail,poi,area'],
    ['limit', String(SUGGEST_LIMIT)],
  ];
  if (near) params.push(['near', `${near.lon},${near.lat}`]);
  const result = await apiFetch(`/api/v1/search?${toQueryString(params)}`, {
    schema: searchSchema,
    signal,
  });
  return result.items;
}

/** `GET /api/v1/trails`: one page of trails for the text and the filters. */
export function fetchTrails(
  q: string,
  filters: ExploreFilters,
  near: Position | null,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<TrailPage> {
  const query = toQueryString(trailParams(q, filters, near, cursor));
  return apiFetch(`/api/v1/trails?${query}`, { schema: trailPageSchema, signal });
}
