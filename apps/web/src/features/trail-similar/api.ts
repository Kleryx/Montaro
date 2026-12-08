import { z } from 'zod';

import { trailSummarySchema } from '@/features/explore/api';
import { apiFetch } from '@/lib/api';

/** `GET /api/v1/trails/{slug}/similar`: at most 6 trails; `null` values mean "unknown". */
export const similarSchema = z.object({ items: z.array(trailSummarySchema) });
export type SimilarTrails = z.infer<typeof similarSchema>;

export function similarKey(slug: string) {
  return ['trail-similar', slug] as const;
}

export function fetchSimilar(slug: string, signal?: AbortSignal): Promise<SimilarTrails> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/similar`, {
    schema: similarSchema,
    signal,
  });
}
