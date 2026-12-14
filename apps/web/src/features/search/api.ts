import { z } from 'zod';

import { trailSummarySchema } from '@/features/explore/api';
import { apiFetch } from '@/lib/api';

export const SEARCH_TYPES = ['trail', 'poi', 'area'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const MIN_QUERY = 2;
export const SUGGESTION_LIMIT = 10;
export const PAGE_LIMIT = 25;

const markingSchema = z.object({
  shape: z.enum(['stripe', 'cross', 'triangle', 'dot', 'unknown']),
  color: z.enum(['red', 'blue', 'yellow', 'other', 'unknown']),
});

export const searchItemSchema = z.object({
  type: z.enum(SEARCH_TYPES),
  id: z.string(),
  slug: z.string().nullable().optional(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  marking: markingSchema.nullable().optional(),
  length_m: z.number().nullable().optional(),
  center: z.tuple([z.number(), z.number()]).nullable().optional(),
  score: z.number().optional(),
});
export type SearchItem = z.infer<typeof searchItemSchema>;

export const searchResponseSchema = z.object({ items: z.array(searchItemSchema) });
export type SearchResponse = z.infer<typeof searchResponseSchema>;

export function searchKey(q: string, types: readonly SearchType[]) {
  return ['search', q, types] as const;
}

export function fetchSearch(
  q: string,
  types: readonly SearchType[],
  limit: number,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const params = new URLSearchParams({ q, limit: String(limit) });
  if (types.length > 0) params.set('types', types.join(','));
  return apiFetch(`/api/v1/search?${params.toString()}`, {
    schema: searchResponseSchema,
    signal,
  });
}

/** `GET /api/v1/search/question` (#1023): the area and the conditions written in a question. */
export const questionResultsSchema = z.object({
  understood: z.boolean(),
  filters: z.record(z.string(), z.unknown()),
  chips: z.array(z.object({ field: z.string(), value: z.unknown() })),
  unsupported: z.array(z.string()),
  items: z.array(trailSummarySchema),
  nearby: z.array(trailSummarySchema),
  nearby_kind: z.enum(['same_area', 'any_area']).nullable(),
});
export type QuestionResults = z.infer<typeof questionResultsSchema>;

export function fetchQuestion(
  q: string,
  locale: string,
  signal?: AbortSignal,
): Promise<QuestionResults> {
  const params = new URLSearchParams({ q, locale });
  return apiFetch(`/api/v1/search/question?${params}`, { schema: questionResultsSchema, signal });
}
