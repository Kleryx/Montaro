import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const HAZARD_TYPES = [
  'bear',
  'sheepdog',
  'infrastructure',
  'rockfall',
  'fallen_tree',
  'flooding',
  'other',
] as const;
export type HazardType = (typeof HAZARD_TYPES)[number];

const pointSchema = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number(), z.number()]).rest(z.number()),
});

/** `Hazard` of `GET /api/v1/hazards`: always a community report, never an official alert. */
export const hazardSchema = z.object({
  id: z.string(),
  type: z.enum(HAZARD_TYPES),
  geometry: pointSchema,
  observed_at: z.string(),
  expires_at: z.string(),
  text: z.string(),
  author: z.object({ id: z.string(), display_name: z.string() }),
  confirmations: z.number().int(),
  status: z.enum(['visible', 'hidden']),
});
export type Hazard = z.infer<typeof hazardSchema>;

export const hazardListSchema = z.object({ items: z.array(hazardSchema) });

export interface HazardInput {
  type: HazardType;
  geometry: { type: 'Point'; coordinates: [number, number] };
  observed_at: string;
  text: string;
  photo_ids: string[];
}

export function hazardsKey(scope: { trailSlug?: string; bbox?: string }) {
  return ['hazards', scope.trailSlug ?? null, scope.bbox ?? null] as const;
}

/** The reports near a trail (`trail_slug`) or inside a box (`bbox`: west,south,east,north). */
export function fetchHazards(
  scope: { trailSlug?: string; bbox?: string },
  signal?: AbortSignal,
): Promise<z.infer<typeof hazardListSchema>> {
  const query = scope.trailSlug
    ? `trail_slug=${encodeURIComponent(scope.trailSlug)}`
    : `bbox=${encodeURIComponent(scope.bbox ?? '')}`;
  return apiFetch(`/api/v1/hazards?${query}`, { schema: hazardListSchema, signal });
}

export function createHazard(input: HazardInput): Promise<Hazard> {
  return apiFetch('/api/v1/hazards', { method: 'POST', body: input, schema: hazardSchema });
}

export function confirmHazard(id: string): Promise<Hazard> {
  return apiFetch(`/api/v1/hazards/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    schema: hazardSchema,
  });
}
