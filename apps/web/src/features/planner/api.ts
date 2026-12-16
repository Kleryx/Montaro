import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import type { Profile, RouteOptions, Waypoint } from './types';

const lineStringSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(z.array(z.number())),
});

const nullableInt = z.number().nullable();

/** `POST /api/v1/routing/route` (contract in #80). Unknown values are `null`, never 0. */
export const routeResponseSchema = z.object({
  geometry: lineStringSchema,
  waypoints_snapped: z.array(
    z.object({ lon: z.number(), lat: z.number(), snap_distance_m: z.number() }),
  ),
  stats: z.object({
    length_m: z.number(),
    ascent_m: nullableInt,
    descent_m: nullableInt,
    duration_s: nullableInt,
    min_ele_m: nullableInt,
    max_ele_m: nullableInt,
  }),
  legs: z.array(
    z.object({
      length_m: z.number(),
      duration_s: nullableInt,
      // Missing from an API older than #1420: unknown, like `null`.
      ascent_m: nullableInt.optional(),
      descent_m: nullableInt.optional(),
    }),
  ),
  surfaces: z.array(z.object({ type: z.string(), length_m: z.number() })),
  sac_scale: z.array(z.object({ value: z.string(), length_m: z.number() })),
  trails_used: z.array(
    z.object({
      slug: z.string(),
      name: z.string().nullable(),
      marking: z.object({ shape: z.string(), color: z.string() }),
      length_m: z.number(),
    }),
  ),
  attribution: z.array(z.string()),
});
export type RouteResponse = z.infer<typeof routeResponseSchema>;

export interface RouteRequest {
  waypoints: Pick<Waypoint, 'lon' | 'lat'>[];
  profile: Profile;
  options: RouteOptions;
}

export function fetchRoute(request: RouteRequest, signal?: AbortSignal): Promise<RouteResponse> {
  return apiFetch('/api/v1/routing/route', {
    method: 'POST',
    body: {
      waypoints: request.waypoints.map(({ lon, lat }) => ({ lon, lat })),
      profile: request.profile,
      options: request.options,
    },
    schema: routeResponseSchema,
    signal,
  });
}

const position = z.array(z.number());

/** The part of `GET /api/v1/trails/{slug}` the planner needs. */
export const trailSchema = z.object({
  slug: z.string(),
  name: z.string(),
  activity: z.string(),
  geometry: z
    .discriminatedUnion('type', [
      z.object({ type: z.literal('LineString'), coordinates: z.array(position) }),
      z.object({ type: z.literal('MultiLineString'), coordinates: z.array(z.array(position)) }),
    ])
    .nullable(),
});
export type TrailForPlanner = z.infer<typeof trailSchema>;

export function fetchTrail(slug: string, signal?: AbortSignal): Promise<TrailForPlanner> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}`, { schema: trailSchema, signal });
}
