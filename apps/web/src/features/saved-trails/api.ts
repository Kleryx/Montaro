import { z } from 'zod';

import { trailSummarySchema } from '@/features/explore/api';
import { apiFetch } from '@/lib/api';

export const SAVED_PAGE_LIMIT = 20;

export const savedIdsKey = ['saved-trails', 'ids'] as const;
export const savedListKey = ['saved-trails', 'list'] as const;

export const savedIdsSchema = z.object({ ids: z.array(z.string()) });
export type SavedIds = z.infer<typeof savedIdsSchema>;

export const savedItemSchema = z.object({
  trail: trailSummarySchema,
  saved_at: z.string(),
});
export type SavedItem = z.infer<typeof savedItemSchema>;

export const savedPageSchema = z.object({
  items: z.array(savedItemSchema),
  next_cursor: z.string().nullable(),
});
export type SavedPage = z.infer<typeof savedPageSchema>;

const emptySchema = z.unknown();

export const fetchSavedIds = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/saved-trails/ids', { schema: savedIdsSchema, signal });

export function fetchSavedPage(cursor: string | null, signal?: AbortSignal): Promise<SavedPage> {
  const params = new URLSearchParams({ limit: String(SAVED_PAGE_LIMIT) });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/me/saved-trails?${params.toString()}`, {
    schema: savedPageSchema,
    signal,
  });
}

export const saveTrail = (trailId: string) =>
  apiFetch(`/api/v1/me/saved-trails/${encodeURIComponent(trailId)}`, {
    method: 'PUT',
    schema: emptySchema,
  });

export const unsaveTrail = (trailId: string) =>
  apiFetch(`/api/v1/me/saved-trails/${encodeURIComponent(trailId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
