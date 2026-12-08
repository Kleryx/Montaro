import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const PHOTOS_PAGE_LIMIT = 20;

export const photoSchema = z.object({
  id: z.string(),
  status: z.enum(['processing', 'visible', 'pending_review', 'rejected']),
  urls: z
    .object({
      thumb_400: z.string(),
      medium_1024: z.string(),
      large_2048: z.string(),
    })
    .nullable(),
  caption: z.string().nullable(),
  alt_text: z.string().nullable(),
  author: z.object({ id: z.string(), display_name: z.string() }),
  location: z.object({ lon: z.number(), lat: z.number() }).nullable(),
  taken_at: z.string().nullable(),
  created_at: z.string(),
});
export type Photo = z.infer<typeof photoSchema>;

export const photosPageSchema = z.object({
  items: z.array(photoSchema),
  next_cursor: z.string().nullable(),
});
export type PhotosPage = z.infer<typeof photosPageSchema>;

export const photosKey = (targetType: string, targetId: string) =>
  ['photos', targetType, targetId] as const;

export function fetchPhotos(
  targetType: string,
  targetId: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<PhotosPage> {
  const params = new URLSearchParams({ target_type: targetType, target_id: targetId });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/photos?${params.toString()}`, { schema: photosPageSchema, signal });
}
