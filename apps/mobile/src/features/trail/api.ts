import { z } from 'zod';

import { apiFetch } from '@/lib/api';

const markingSchema = z.object({
  shape: z.enum(['stripe', 'cross', 'triangle', 'dot', 'unknown']),
  color: z.enum(['red', 'blue', 'yellow', 'other', 'unknown']),
  raw: z.string().nullable().optional(),
});

const position = z.tuple([z.number(), z.number()]).rest(z.number());

const multiLineStringSchema = z.object({
  type: z.literal('MultiLineString'),
  coordinates: z.array(z.array(position)),
});

export const poiSchema = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string().nullable(),
  ele_m: z.number().nullable(),
  distance_along_m: z.number(),
  distance_from_trail_m: z.number(),
  geometry: z.object({ type: z.literal('Point'), coordinates: position }),
});
export type TrailPoi = z.infer<typeof poiSchema>;

const stageSchema = z.object({
  slug: z.string(),
  name: z.string(),
  stage_number: z.number().nullable(),
  length_m: z.number().nullable(),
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
  areas: z.array(z.object({ id: z.string(), kind: z.string(), name: z.string().nullable() })),
  status: z.enum(['active', 'retired']),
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
  stages: z.array(stageSchema),
  parent: z.object({ slug: z.string(), name: z.string() }).nullable(),
  source: z.object({
    type: z.literal('osm'),
    osm_type: z.string(),
    osm_id: z.number(),
    osm_url: z.string(),
    osm_timestamp: z.string().nullable(),
    imported_at: z.string().nullable(),
  }),
  attribution: z.array(z.string()),
  tags: z.record(z.string(), z.unknown()),
  /** The cover photo (#638): an editor's choice or the most recent visible photo. */
  cover: z
    .object({
      photo_id: z.string(),
      urls: z.object({ thumb_400: z.string(), medium_1024: z.string(), large_2048: z.string() }),
      alt_text: z.string().nullable(),
    })
    .nullable()
    .optional(),
});
export type TrailDetail = z.infer<typeof trailDetailSchema>;

export function trailKey(slug: string) {
  return ['trail', slug] as const;
}

export function fetchTrail(slug: string, signal?: AbortSignal): Promise<TrailDetail> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}`, {
    schema: trailDetailSchema,
    signal,
  });
}

/** The `details` of a `410 trail_retired` error; every field may be missing. */
export interface RetiredDetails {
  retiredAt: string | null;
  name: string | null;
  osmUrl: string | null;
}

export function retiredDetails(details: Record<string, unknown>): RetiredDetails {
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value !== '' ? value : null;
  return {
    retiredAt: text(details.retired_at),
    name: text(details.name),
    osmUrl: text(details.osm_url),
  };
}

/** `GET /api/v1/trails/{slug}/profile`; a `null` elevation is unknown. */
export const profileSchema = z.object({
  direction: z.enum(['forward', 'reverse']),
  sample_interval_m: z.number(),
  distances_m: z.array(z.number()),
  elevations_m: z.array(z.number().nullable()),
  parts: z.array(z.object({ start_index: z.number(), end_index: z.number() })),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
});
export type TrailProfile = z.infer<typeof profileSchema>;

export function fetchProfile(slug: string, signal?: AbortSignal): Promise<TrailProfile> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/profile?direction=forward`, {
    schema: profileSchema,
    signal,
  });
}

/** Official alerts (alerts contract): source and dates are always present. */
export const alertSchema = z.object({
  id: z.string(),
  type: z.enum([
    'closure',
    'weather',
    'avalanche',
    'wildlife',
    'rockfall',
    'water',
    'infrastructure',
    'other',
  ]),
  severity: z.enum(['info', 'warning', 'critical']),
  title: z.object({ ro: z.string(), en: z.string().nullable() }),
  body: z.object({ ro: z.string(), en: z.string().nullable() }),
  source: z.object({ name: z.string(), url: z.string() }),
  published_at: z.string(),
  valid_from: z.string(),
  valid_until: z.string().nullable(),
});
export type TrailAlert = z.infer<typeof alertSchema>;

const alertListSchema = z.object({ items: z.array(alertSchema) });

export function fetchTrailAlerts(slug: string, signal?: AbortSignal): Promise<TrailAlert[]> {
  const params = new URLSearchParams({ trail_slug: slug });
  return apiFetch(`/api/v1/alerts?${params.toString()}`, { schema: alertListSchema, signal }).then(
    (response) => response.items,
  );
}

const nullableNumber = z.number().nullable();

const weatherPointSchema = z.object({
  kind: z.enum(['start', 'highest', 'end']),
  name: z.string().nullable(),
  ele_m: nullableNumber,
  daily: z.object({
    temperature_min_c: nullableNumber,
    temperature_max_c: nullableNumber,
    precipitation_sum_mm: nullableNumber,
    wind_gusts_max_kmh: nullableNumber,
  }),
  freezing_level_m: nullableNumber,
});
export type WeatherPoint = z.infer<typeof weatherPointSchema>;

/** `GET /api/v1/trails/{slug}/weather?date=YYYY-MM-DD` (weather contract): missing values are `null`. */
export const weatherSchema = z.object({
  date: z.string(),
  provider: z.object({ id: z.string(), name: z.string(), attribution: z.string(), url: z.string() }),
  generated_at: z.string().nullable(),
  fetched_at: z.string(),
  stale: z.boolean(),
  points: z.array(weatherPointSchema),
});
export type TrailWeather = z.infer<typeof weatherSchema>;

export function fetchWeather(slug: string, date: string, signal?: AbortSignal): Promise<TrailWeather> {
  return apiFetch(
    `/api/v1/trails/${encodeURIComponent(slug)}/weather?date=${encodeURIComponent(date)}`,
    { schema: weatherSchema, signal },
  );
}

export const savedIdsSchema = z.object({ ids: z.array(z.string()) });

export function fetchSavedIds(signal?: AbortSignal): Promise<string[]> {
  return apiFetch('/api/v1/me/saved-trails/ids', { schema: savedIdsSchema, signal }).then(
    (response) => response.ids,
  );
}
