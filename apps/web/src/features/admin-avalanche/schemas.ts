import { z } from 'zod';

export const LEVELS = [1, 2, 3, 4, 5] as const;

/** The same limit as the API (`elevation_threshold_m`). */
export const MAX_THRESHOLD_M = 3000;

export const areaRefSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  kind: z.string(),
});
export type AreaRef = z.infer<typeof areaRefSchema>;

export const bulletinSchema = z.object({
  id: z.string(),
  valid_from: z.string(),
  valid_until: z.string(),
  level_below: z.number().int(),
  level_above: z.number().int(),
  elevation_threshold_m: z.number().int(),
  source_name: z.string(),
  source_url: z.string(),
  published_at: z.string(),
  note_ro: z.string().nullable(),
  note_en: z.string().nullable(),
  area_ids: z.array(z.string()),
  areas: z.array(areaRefSchema),
  active: z.boolean(),
  updated_at: z.string(),
});
export type Bulletin = z.infer<typeof bulletinSchema>;

export const bulletinPageSchema = z.object({
  items: z.array(bulletinSchema),
  next_cursor: z.string().nullable(),
});

/** What `POST` and `PATCH /api/v1/admin/avalanche-bulletins` receive. */
export interface BulletinInput {
  valid_from: string;
  valid_until: string;
  level_below: number;
  level_above: number;
  elevation_threshold_m: number;
  source_name: string;
  source_url: string;
  published_at: string;
  note_ro: string | null;
  note_en: string | null;
  area_ids: string[];
}

export const areaHitSchema = z.object({
  type: z.string(),
  id: z.string(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
});
export type AreaHit = z.infer<typeof areaHitSchema>;
export const areaSearchSchema = z.object({ items: z.array(areaHitSchema) });
