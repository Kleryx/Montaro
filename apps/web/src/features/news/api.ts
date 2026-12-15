import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** `GET /api/v1/news`: items from public feeds, newest first; `published_at` null means unknown. */
export const newsItemSchema = z.object({
  id: z.string(),
  source_id: z.string(),
  source_name: z.string(),
  source_url: z.string(),
  title: z.string(),
  url: z.string(),
  summary: z.string().nullable(),
  published_at: z.string().nullable(),
});

export const newsListSchema = z.object({
  items: z.array(newsItemSchema),
  next_cursor: z.string().nullable(),
  sources: z.array(z.object({ id: z.string(), name: z.string(), url: z.string() })),
});

export type NewsItem = z.infer<typeof newsItemSchema>;
export type NewsList = z.infer<typeof newsListSchema>;

export const NEWS_PAGE_SIZE = 20;

export function newsKey(source: string | null) {
  return ['news', source] as const;
}

export function fetchNews(
  source: string | null,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<NewsList> {
  const params = new URLSearchParams({ limit: String(NEWS_PAGE_SIZE) });
  if (source) params.set('source', source);
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/news?${params.toString()}`, { schema: newsListSchema, signal });
}
