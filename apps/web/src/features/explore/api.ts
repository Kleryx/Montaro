import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import { applyFilters, FILTER_PARAMS, hasNear, parseFilters } from '../explore-filters/filters';

export const PAGE_LIMIT = 20;
/** The API refuses a `bbox` with a side longer than this many degrees (`bbox_too_large`). */
export const MAX_BBOX_SIDE_DEG = 2;
/** The API accepts a text query of 2 to 100 characters (`q`). */
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;

const shape = z.enum(['stripe', 'cross', 'triangle', 'dot', 'unknown']).catch('unknown');
const color = z.enum(['red', 'blue', 'yellow', 'other', 'unknown']).catch('unknown');

/** The cover photo of a trail (#638): an editor's choice or its most recent visible photo. */
export const coverSchema = z.object({
  photo_id: z.string(),
  urls: z.object({ thumb_400: z.string(), medium_1024: z.string(), large_2048: z.string() }),
  alt_text: z.string().nullable(),
  author: z.object({ id: z.string(), display_name: z.string() }),
  chosen: z.boolean(),
});
export type Cover = z.infer<typeof coverSchema>;

/** A trail of `GET /api/v1/trails`. `null` means "unknown"; it is never shown as 0. */
export const trailSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  from_name: z.string().nullable().optional(),
  to_name: z.string().nullable().optional(),
  ref: z.string().nullable().optional(),
  activity: z.string(),
  marking: z.object({ shape, color }).nullable().optional(),
  length_m: z.number().nullable(),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable().optional(),
  duration_s: z.number().nullable(),
  effort: z.number().nullable(),
  sac_scale_max: z.string().nullable().optional(),
  dog_policy: z.enum(['allowed', 'leashed', 'forbidden', 'unknown']).optional().catch('unknown'),
  is_loop: z.boolean().nullable().optional(),
  start: z
    .object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) })
    .loose()
    .nullable(),
  bbox: z.array(z.number()).nullable().optional(),
  areas: z.array(z.object({ id: z.string(), kind: z.string(), name: z.string().nullable() })),
  status: z.string().optional(),
  cover: coverSchema.nullable().optional(),
});
export type TrailSummary = z.infer<typeof trailSummarySchema>;

export const trailPageSchema = z.object({
  items: z.array(trailSummarySchema),
  next_cursor: z.string().nullable(),
  total_estimate: z.number(),
});
export type TrailPage = z.infer<typeof trailPageSchema>;

export type Bbox = [west: number, south: number, east: number, north: number];

/** `minLon,minLat,maxLon,maxLat` from the URL; `null` when it is not a valid box. */
export function parseBbox(value: string | null): Bbox | null {
  if (!value) return null;
  const parts = value.split(',').map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite)) return null;
  const [west, south, east, north] = parts as Bbox;
  if (!(-180 <= west && west < east && east <= 180)) return null;
  if (!(-90 <= south && south < north && north <= 90)) return null;
  return [west, south, east, north];
}

export function formatBbox(bbox: Bbox): string {
  return bbox.map((n) => String(Math.round(n * 1e5) / 1e5)).join(',');
}

/**
 * Makes a box fit the API limit by keeping its centre; `clamped` tells when it had to shrink.
 */
export function clampBbox(bbox: Bbox): { bbox: Bbox; clamped: boolean } {
  const [west, south, east, north] = bbox;
  const shrink = (low: number, high: number): [number, number, boolean] => {
    if (high - low <= MAX_BBOX_SIDE_DEG) return [low, high, false];
    const middle = (low + high) / 2;
    return [middle - MAX_BBOX_SIDE_DEG / 2, middle + MAX_BBOX_SIDE_DEG / 2, true];
  };
  const [w, e, wide] = shrink(west, east);
  const [s, n, tall] = shrink(south, north);
  return { bbox: [w, s, e, n], clamped: wide || tall };
}

/**
 * The query of the list for the URL of the page: the filters (invalid values are dropped, defaults
 * left out), `bbox`, `near` and `q` (the text search). The cursor and `limit` are added per request.
 */
export function trailsQuery(params: URLSearchParams): string {
  const filters = parseFilters(params);
  const query = applyFilters(new URLSearchParams(), filters);
  const bbox = parseBbox(params.get('bbox'));
  if (bbox) query.set('bbox', formatBbox(bbox));
  const text = (params.get('q') ?? '').trim().slice(0, MAX_QUERY);
  if (text.length >= MIN_QUERY) query.set('q', text);
  if (hasNear(params)) query.set('near', params.get('near') ?? '');
  // The lower time bound comes from the quick filter of the landing page (#1036); the filter panel
  // has no control for it, so it is read here and kept as long as it is in the URL.
  const durationMin = params.get('duration_min');
  if (durationMin && /^\d{1,7}$/.test(durationMin)) query.set('duration_min', durationMin);
  return query.toString();
}

/** The parameters of the URL that change the list (everything but the map hash). */
export const LIST_PARAMS = [...FILTER_PARAMS, 'bbox', 'near', 'q', 'duration_min'] as const;

export function fetchTrailPage(
  query: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<TrailPage> {
  const params = new URLSearchParams(query);
  params.set('limit', String(PAGE_LIMIT));
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/trails?${params.toString()}`, { schema: trailPageSchema, signal });
}

/** A massif of `GET /api/v1/trails/areas` with the number of its active trails. */
export const massifListSchema = z.object({
  items: z.array(z.object({ id: z.string(), name: z.string(), trail_count: z.number() })),
});
export type MassifList = z.infer<typeof massifListSchema>;

export function fetchMassifs(signal?: AbortSignal): Promise<MassifList> {
  return apiFetch('/api/v1/trails/areas', { schema: massifListSchema, signal });
}
