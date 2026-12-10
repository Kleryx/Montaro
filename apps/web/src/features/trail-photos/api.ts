import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const PHOTOS_PAGE_LIMIT = 20;

const lonLatSchema = z.object({ lon: z.number(), lat: z.number() });

/** Where an imported photo comes from (#747). The app only shows it behind the small "i" (#749). */
export const creditSchema = z.object({
  provider: z.string(),
  source_url: z.string(),
  author: z.string().nullable(),
  author_url: z.string().nullable(),
  license: z.string(),
  license_url: z.string().nullable(),
});
export type Credit = z.infer<typeof creditSchema>;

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
  location: lonLatSchema.nullable(),
  taken_at: z.string().nullable(),
  created_at: z.string(),
  credit: creditSchema.nullable().optional(),
  subject_location: lonLatSchema.nullable().optional(),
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

/** The position a photo is drawn at: what it shows when the source says, else the camera. */
export function photoPosition(photo: Photo): { lon: number; lat: number } | null {
  return photo.subject_location ?? photo.location;
}

export const mapPhotosSchema = z.object({ items: z.array(photoSchema), truncated: z.boolean() });
export type MapPhotos = z.infer<typeof mapPhotosSchema>;

/** Visible photos with a position inside `bbox` (west, south, east, north). */
export function fetchMapPhotos(
  bbox: readonly [number, number, number, number],
  signal?: AbortSignal,
): Promise<MapPhotos> {
  const params = new URLSearchParams({ bbox: bbox.join(',') });
  return apiFetch(`/api/v1/photos/map?${params.toString()}`, { schema: mapPhotosSchema, signal });
}
