import { z } from 'zod';

const marking = z.object({
  shape: z.enum(['stripe', 'cross', 'triangle', 'dot', 'unknown']).catch('unknown'),
  color: z.enum(['red', 'blue', 'yellow', 'other', 'unknown']).catch('unknown'),
});

const trailSummary = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  marking: marking.nullable(),
  length_m: z.number().nullable(),
});

export const placeTrailSchema = z.object({ trail: trailSummary, distance_from_trail_m: z.number() });

export const placeTrailsSchema = z.object({
  radius_m: z.number(),
  items: z.array(placeTrailSchema),
});

export const placeSchema = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string().nullable(),
  ele_m: z.number().nullable(),
  geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) }),
  facts: z.object({
    opening_hours: z.string().nullable(),
    website: z.string().nullable(),
    phone: z.string().nullable(),
    capacity: z.number().nullable(),
    drinking_water: z.boolean().nullable(),
    climbing_grade_min: z.string().nullable().optional(),
    climbing_grade_max: z.string().nullable().optional(),
    climbing_routes: z.number().nullable().optional(),
  }),
  areas: z.array(z.object({ id: z.string(), kind: z.string(), name: z.string().nullable() })),
  trails: z.array(placeTrailSchema),
  source: z.object({ osm_type: z.string(), osm_id: z.number(), osm_url: z.string() }),
  attribution: z.array(z.string()).optional(),
});

export type Place = z.infer<typeof placeSchema>;
export type PlaceTrails = z.infer<typeof placeTrailsSchema>;
export type PlaceTrail = Place['trails'][number];
