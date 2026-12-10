import { z } from 'zod';

import { coverSchema as summaryCoverSchema } from '@/features/explore/api';
import { creditSchema } from '@/features/trail-photos/api';
import { apiFetch } from '@/lib/api';

const markingSchema = z.object({
  shape: z.enum(['stripe', 'cross', 'triangle', 'dot', 'unknown']),
  color: z.enum(['red', 'blue', 'yellow', 'other', 'unknown']),
  raw: z.string().nullable().optional(),
});

const areaSchema = z.object({
  id: z.string(),
  kind: z.string(),
  name: z.string().nullable(),
});

const pointSchema = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number(), z.number()]).rest(z.number()),
});

/** The cover with the credit of an imported photo, shown only behind the "i" (#749). */
const coverSchema = summaryCoverSchema.extend({ credit: creditSchema.nullable().optional() });

const multiLineStringSchema = z.object({
  type: z.literal('MultiLineString'),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()]).rest(z.number()))),
});

export const poiSchema = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string().nullable(),
  ele_m: z.number().nullable(),
  distance_along_m: z.number(),
  distance_from_trail_m: z.number(),
  geometry: pointSchema,
});
export type TrailPoi = z.infer<typeof poiSchema>;

/** The stretch between two consecutive places (start, POIs, end), in the trail's direction. */
export const segmentSchema = z.object({
  from_m: z.number(),
  to_m: z.number(),
  length_m: z.number(),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
  duration_s: z.number().nullable(),
  duration_reverse_s: z.number().nullable(),
  unknown_reason: z.enum(['missing_profile', 'missing_elevation']).nullable(),
});
export type TrailSegment = z.infer<typeof segmentSchema>;

const stageSchema = z.object({
  slug: z.string(),
  name: z.string(),
  stage_number: z.number().nullable(),
  length_m: z.number().nullable(),
});
export type TrailStage = z.infer<typeof stageSchema>;

const sourceSchema = z.object({
  type: z.literal('osm'),
  osm_type: z.string(),
  osm_id: z.number(),
  osm_url: z.string(),
  osm_timestamp: z.string().nullable(),
  imported_at: z.string().nullable(),
});

/** `GET /api/v1/trails/{slug}`: every `TrailSummary` field plus the detail fields. */
export const trailDetailSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  from_name: z.string().nullable(),
  to_name: z.string().nullable(),
  ref: z.string().nullable(),
  activity: z.string(),
  marking: markingSchema.nullable(),
  length_m: z.number().nullable(),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
  duration_s: z.number().nullable(),
  effort: z.number().nullable(),
  sac_scale_max: z.string().nullable(),
  is_loop: z.boolean().nullable(),
  start: z.record(z.string(), z.unknown()).nullable(),
  bbox: z.array(z.number()).nullable(),
  areas: z.array(areaSchema),
  status: z.enum(['active', 'retired']),
  // Optional so a page still renders against an API without #638.
  cover: coverSchema.nullable().optional(),
  description: z.string().nullable(),
  website: z.string().nullable(),
  operator: z.string().nullable(),
  network: z.enum(['iwn', 'nwn', 'rwn', 'lwn']).nullable(),
  min_ele_m: z.number().nullable(),
  max_ele_m: z.number().nullable(),
  duration_reverse_s: z.number().nullable(),
  direction_confidence: z.enum(['high', 'low', 'unknown']),
  osm_direction_reversed: z.boolean(),
  gaps: z.object({ count: z.number(), length_m: z.number() }),
  geometry: multiLineStringSchema.nullable(),
  pois: z.array(poiSchema),
  // Optional so a page still renders against an API without #634.
  segments: z.array(segmentSchema).optional().default([]),
  stages: z.array(stageSchema),
  parent: z.object({ slug: z.string(), name: z.string() }).nullable(),
  source: sourceSchema,
  attribution: z.array(z.string()),
  tags: z.record(z.string(), z.unknown()),
});
export type TrailDetail = z.infer<typeof trailDetailSchema>;

/** The `details` of a `410 trail_retired` error. */
export const retiredDetailsSchema = z.object({
  retired_at: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  osm_url: z.string().nullable().optional(),
});
export type RetiredDetails = z.infer<typeof retiredDetailsSchema>;

export function trailKey(slug: string) {
  return ['trail', slug] as const;
}

export function fetchTrail(slug: string, signal?: AbortSignal): Promise<TrailDetail> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}`, {
    schema: trailDetailSchema,
    signal,
  });
}

/** An editor makes one of the trail's visible photos its cover (#638). */
export function setTrailCover(slug: string, photoId: string) {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/cover`, {
    method: 'PUT',
    body: { photo_id: photoId },
    schema: coverSchema,
  });
}

/** Back to the automatic cover: the most recent visible photo, or none. */
export function clearTrailCover(slug: string) {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/cover`, {
    method: 'DELETE',
    schema: coverSchema.nullable(),
  });
}
