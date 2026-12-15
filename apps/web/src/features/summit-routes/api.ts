import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const SUMMIT_STATUSES = ['proposed', 'approved', 'rejected'] as const;
export type SummitStatus = (typeof SUMMIT_STATUSES)[number];

const markingSchema = z
  .object({ shape: z.string().nullable().optional(), color: z.string().nullable().optional() })
  .passthrough()
  .nullable();

export const legSchema = z.object({
  trail_id: z.string(),
  name: z.string().nullable(),
  slug: z.string().nullable(),
  marking: markingSchema,
  length_m: z.number(),
});
export type SummitLeg = z.infer<typeof legSchema>;

const pointSchema = z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) });

export const summarySchema = z.object({
  id: z.string(),
  peak_id: z.string(),
  peak_name: z.string().nullable(),
  peak_ele_m: z.number().nullable(),
  start: z.object({
    kind: z.enum(['hut', 'trailhead']),
    name: z.string().nullable(),
    poi_id: z.string().nullable(),
    point: pointSchema,
  }),
  length_m: z.number(),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
  duration_s: z.number().nullable(),
  duration_down_s: z.number().nullable(),
  max_sac: z.string().nullable(),
  legs: z.array(legSchema),
  status: z.enum(SUMMIT_STATUSES),
  review_note: z.string().nullable(),
  reviewed_at: z.string().nullable(),
  generated_at: z.string(),
});
export type SummitRouteSummary = z.infer<typeof summarySchema>;

export const routeSchema = summarySchema.extend({
  geom: z.object({
    type: z.literal('LineString'),
    coordinates: z.array(z.tuple([z.number(), z.number()]).rest(z.number())),
  }),
  profile: z
    .object({ distances_m: z.array(z.number()), elevations_m: z.array(z.number().nullable()) })
    .nullable(),
});
export type SummitRoute = z.infer<typeof routeSchema>;

const listSchema = z.object({
  items: z.array(summarySchema),
  counts: z.record(z.string(), z.number()),
});

export const peakRoutesKey = (peakId: string) => ['summit-routes', 'peak', peakId] as const;
export const adminListKey = (status: SummitStatus | 'all', q: string) =>
  ['admin', 'summit-routes', status, q] as const;
export const adminRouteKey = (id: string) => ['admin', 'summit-routes', 'one', id] as const;

/** The approved ascents of a peak; empty when none was approved. */
export function fetchPeakRoutes(peakId: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/pois/${encodeURIComponent(peakId)}/summit-routes`, {
    schema: z.object({ items: z.array(routeSchema) }),
    signal,
  });
}

export function listSummitRoutes(status: SummitStatus | 'all', q: string, signal?: AbortSignal) {
  const query = new URLSearchParams();
  if (status !== 'all') query.set('status', status);
  if (q.trim()) query.set('q', q.trim());
  const qs = query.toString();
  return apiFetch(`/api/v1/admin/summit-routes${qs ? `?${qs}` : ''}`, { schema: listSchema, signal });
}

export function fetchSummitRoute(id: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/admin/summit-routes/${encodeURIComponent(id)}`, {
    schema: routeSchema,
    signal,
  });
}

export function reviewSummitRoute(id: string, decision: SummitStatus, note: string | null) {
  return apiFetch(`/api/v1/admin/summit-routes/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: { decision, note },
    schema: routeSchema,
  });
}

export const searchAscentsKey = (query: string) => ['summit-routes', 'search', query] as const;

/** Approved ascents for the trails list: `bbox`, `q` and `area_id` of the list's query. */
export function searchAscents(params: URLSearchParams, signal?: AbortSignal) {
  const query = new URLSearchParams();
  for (const key of ['bbox', 'q', 'area_id']) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  return apiFetch(`/api/v1/summit-routes?${query.toString()}`, {
    schema: z.object({ items: z.array(summarySchema) }),
    signal,
  });
}
