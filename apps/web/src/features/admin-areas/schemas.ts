import { z } from 'zod';

export const geometrySchema = z.object({ type: z.string(), coordinates: z.unknown() });
export type Geometry = z.infer<typeof geometrySchema>;

export const areaSchema = z.object({
  id: z.string(),
  kind: z.literal('massif'),
  name: z.string(),
  geometry: geometrySchema,
  source: z.enum(['osm', 'editor']),
  editable: z.boolean(),
  area_km2: z.number(),
  trail_count: z.number().int().nullable(),
  updated_at: z.string().nullable(),
});
export type Area = z.infer<typeof areaSchema>;

export const areaListSchema = z.object({ items: z.array(areaSchema) });

/** `POST /api/v1/admin/areas`. */
export interface AreaInput {
  name: string;
  geometry: Geometry;
}

/** `PATCH /api/v1/admin/areas/{id}`: only the fields that change. */
export interface AreaPatch {
  name?: string;
  geometry?: Geometry;
}

export const NAME_MIN = 2;
export const NAME_MAX = 80;
