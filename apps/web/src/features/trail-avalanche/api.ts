import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** One active official bulletin, as `GET /api/v1/trails/{slug}/avalanche` returns it. */
export const bulletinSchema = z.object({
  level_below: z.number().int().min(1).max(5),
  level_above: z.number().int().min(1).max(5),
  elevation_threshold_m: z.number().int(),
  valid_from: z.string(),
  valid_until: z.string(),
  source_name: z.string(),
  source_url: z.string(),
  published_at: z.string(),
  note: z.string().nullable(),
});
export type Bulletin = z.infer<typeof bulletinSchema>;

export const avalancheSchema = z.object({ items: z.array(bulletinSchema) });

export function avalancheKey(slug: string, locale: string) {
  return ['trail-avalanche', slug, locale] as const;
}

/** The note comes in the language of the page (`locale`), not the one of the browser. */
export function fetchAvalanche(slug: string, locale: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ locale });
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/avalanche?${params.toString()}`, {
    schema: avalancheSchema,
    signal,
  });
}
