import { z } from 'zod';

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
