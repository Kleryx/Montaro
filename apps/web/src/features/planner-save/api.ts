import { z } from 'zod';

import {
  ACTIVITIES,
  CAMP_KINDS,
  type CampPoint,
  type GearEntry,
  type PlanContent,
  type PlanPoint,
  PROFILES,
  type Trip,
} from '@/features/planner/types';
import { toIso, toLocalInput } from '@/features/trip-plans/form';
import { apiFetch } from '@/lib/api';

export const PLAN_PAGE_LIMIT = 20;
export const plansKey = ['plans'] as const;

export const VISIBILITIES = ['private', 'link'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

const lineStringSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(z.array(z.number())),
});

const statsSchema = z.object({
  length_m: z.number().nullable(),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
  duration_s: z.number().nullable(),
  min_ele_m: z.number().nullable(),
  max_ele_m: z.number().nullable(),
});

const summaryShape = {
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  profile: z.enum(PROFILES),
  // `null` for plans saved before #1424: their activity is the profile.
  activity: z.enum(ACTIVITIES).nullish(),
  stats: statsSchema,
  visibility: z.enum(VISIBILITIES),
  share_url: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
};

const tripSchema = z.object({
  departure_at: z.string().nullable(),
  return_at: z.string().nullable(),
  notes: z.string(),
  gear: z.array(
    z.object({ key: z.string().nullable(), name: z.string().nullable(), packed: z.boolean() }),
  ),
});

/** The trip of an answer as the planner keeps it, with local times. */
export function tripOf(trip: z.infer<typeof tripSchema>): Trip {
  const local = (iso: string | null) => (iso === null ? '' : toLocalInput(iso));
  return {
    departure: local(trip.departure_at),
    return: local(trip.return_at),
    notes: trip.notes,
    gear: trip.gear.flatMap(({ key, name, packed }): GearEntry[] =>
      key !== null ? [{ key, packed }] : name !== null ? [{ name, packed }] : [],
    ),
  };
}

/** The same trip as the API takes it: instants, and `null` for a time that is not chosen. */
function tripBody(trip: Trip) {
  const instant = (local: string) => (local === '' ? null : toIso(local));
  return {
    departure_at: instant(trip.departure),
    return_at: instant(trip.return),
    notes: trip.notes,
    gear: trip.gear,
  };
}

/** `Plan` of `POST|GET|PATCH /api/v1/plans` (contract in #200). */
export const planSchema = z.object({
  ...summaryShape,
  waypoints: z.array(
    z
      .object({
        lon: z.number(),
        lat: z.number(),
        night: z.object({ sleep_min: z.number().nullable() }).nullish(),
      })
      .transform(({ lon, lat, night }): PlanPoint => (night ? { lon, lat, night } : { lon, lat })),
  ),
  geometry: lineStringSchema.nullable(),
  // Missing for a reader who only has the link: the trip is personal.
  trip: tripSchema.nullish(),
  camps: z
    .array(z.object({ lon: z.number(), lat: z.number(), kind: z.enum(CAMP_KINDS) }))
    .default([]),
});
export type Plan = z.infer<typeof planSchema>;

export const planSummarySchema = z.object(summaryShape);
export type PlanSummary = z.infer<typeof planSummarySchema>;

export const planPageSchema = z.object({
  items: z.array(planSummarySchema),
  next_cursor: z.string().nullable(),
});
export type PlanPage = z.infer<typeof planPageSchema>;

export interface PlanInput extends PlanContent {
  name: string;
  description: string | null;
  geometry: z.infer<typeof lineStringSchema> | null;
  visibility: Visibility;
}

/** The body of a create or an update: only the fields that were given. */
function planBody({ trip, camps, ...rest }: Partial<PlanInput>) {
  return {
    ...rest,
    ...(trip ? { trip: tripBody(trip) } : {}),
    ...(camps
      ? { camps: camps.map(({ lon, lat, kind }): CampPoint => ({ lon, lat, kind })) }
      : {}),
  };
}

export const createPlan = (input: PlanInput) =>
  apiFetch('/api/v1/plans', { method: 'POST', body: planBody(input), schema: planSchema });

export const updatePlan = (id: string, input: Partial<PlanInput>) =>
  apiFetch(`/api/v1/plans/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: planBody(input),
    schema: planSchema,
  });

export const fetchPlan = (id: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/plans/${encodeURIComponent(id)}`, { schema: planSchema, signal });

export function fetchPlansPage(cursor: string | null, signal?: AbortSignal): Promise<PlanPage> {
  const params = new URLSearchParams({ limit: String(PLAN_PAGE_LIMIT) });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/plans?${params.toString()}`, { schema: planPageSchema, signal });
}

export const deletePlan = (id: string) =>
  apiFetch(`/api/v1/plans/${encodeURIComponent(id)}`, { method: 'DELETE', schema: z.unknown() });
