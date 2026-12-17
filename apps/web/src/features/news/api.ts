import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** `GET /api/v1/news`: items from public feeds, newest first; `published_at` null means unknown. */
export const newsItemSchema = z.object({
  id: z.string(),
  source_id: z.string(),
  source_name: z.string(),
  source_url: z.string(),
  source_type: z.string(),
  title: z.string(),
  url: z.string(),
  summary: z.string().nullable(),
  publisher_url: z.string().nullable().optional(),
  publisher: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  published_at: z.string().nullable(),
});

export const newsListSchema = z.object({
  items: z.array(newsItemSchema),
  next_cursor: z.string().nullable(),
  total: z.number().int().nullable().optional(),
  total_all: z.number().int().nullable().optional(),
  /** Articles per filter value, each with the other filters applied (first page only). */
  counts: z
    .object({
      types: z.record(z.string(), z.number().int()),
      categories: z.record(z.string(), z.number().int()),
      sites: z.array(
        z.object({
          host: z.string(),
          name: z.string(),
          count: z.number().int(),
          source_id: z.string().nullable(),
        }),
      ),
    })
    .nullable()
    .optional(),
  sources: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      url: z.string(),
      type: z.string(),
      verified_at: z.string().nullable(),
    }),
  ),
});

export type NewsItem = z.infer<typeof newsItemSchema>;
export type NewsList = z.infer<typeof newsListSchema>;

export const NEWS_PAGE_SIZE = 18;

/** Types of sources, in the order of the filter. */
export const SOURCE_TYPES = ['news', 'salvamont', 'blog'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** Topics of the articles, from their title and summary (see `categories.py` in the API). */
export const CATEGORIES = [
  'safety',
  'weather',
  'trails',
  'gear',
  'nature',
  'winter',
  'community',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** The filters of the page; `site` is the site that wrote the article (host, without www). */
export interface NewsFilters {
  type: SourceType | null;
  site: string | null;
  /** Words searched in the title and summary; null: no search. */
  q?: string | null;
  category: Category | null;
}

export function newsKey({ type, site, category, q = null }: NewsFilters) {
  return ['news', type, site, category, q] as const;
}

export function fetchNews(
  { type, site, category, q }: NewsFilters,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<NewsList> {
  const params = new URLSearchParams({ limit: String(NEWS_PAGE_SIZE) });
  if (site) params.set('site', site);
  if (q) params.set('q', q);
  if (type) params.set('type', type);
  if (category) params.set('category', category);
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/news?${params.toString()}`, { schema: newsListSchema, signal });
}
