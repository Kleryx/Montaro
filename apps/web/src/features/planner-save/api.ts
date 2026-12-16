import { z } from 'zod';

import { type PlanPoint, PROFILES } from '@/features/planner/types';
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
  stats: statsSchema,
  visibility: z.enum(VISIBILITIES),
  share_url: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
};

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
});
export type Plan = z.infer<typeof planSchema>;

export const planSummarySchema = z.object(summaryShape);
export type PlanSummary = z.infer<typeof planSummarySchema>;

export const planPageSchema = z.object({
  items: z.array(planSummarySchema),
  next_cursor: z.string().nullable(),
});
export type PlanPage = z.infer<typeof planPageSchema>;

export interface PlanInput {
  name: string;
  description: string | null;
  profile: (typeof PROFILES)[number];
  waypoints: PlanPoint[];
  geometry: z.infer<typeof lineStringSchema> | null;
  visibility: Visibility;
}

export const createPlan = (body: PlanInput) =>
  apiFetch('/api/v1/plans', { method: 'POST', body, schema: planSchema });

export const updatePlan = (id: string, body: Partial<PlanInput>) =>
  apiFetch(`/api/v1/plans/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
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
