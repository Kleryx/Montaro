import { z } from 'zod';

import { CATEGORIES } from '@/features/gear/schemas';

export const PACES = ['slow', 'normal', 'fast', 'personal'] as const;
export type Pace = (typeof PACES)[number];
export const KIDS_AGES = ['under_6', '6_12', 'over_12'] as const;
export type KidsAge = (typeof KIDS_AGES)[number];

export const SOURCE_KEYS = [
  'hazards',
  'reports',
  'warnings',
  'signal',
  'water',
  'huts',
  'area_rules',
] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];

const sourceSchema = z.object({
  available: z.boolean(),
  count: z.number().nullable().optional(),
});

const reasonSchema = z.object({
  code: z.string(),
  params: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .default({}),
  // The hazard or report a reason comes from.
  refs: z.array(z.object({ kind: z.enum(['hazard', 'report']), id: z.string() })).default([]),
});

/** `GET /api/v1/gear/recommendations`, with the departure, pace and sources of the day. */
export const tourRecommendationsSchema = z.object({
  items: z.array(
    z.object({
      item_key: z.string(),
      category: z.enum(CATEGORIES),
      reasons: z.array(reasonSchema),
    }),
  ),
  inputs: z.object({
    duration_s: z.number().nullable().optional(),
    max_ele_m: z.number().nullable().optional(),
    season: z.string().nullable().optional(),
    forecast_available: z.boolean(),
    departure: z.string().nullable().optional(),
    estimated_arrival: z.string().nullable().optional(),
    sunset: z.string().nullable().optional(),
    pace: z.enum(PACES).nullable().optional(),
    sources: z.object({
      hazards: sourceSchema.optional(),
      reports: sourceSchema.optional(),
      warnings: sourceSchema.optional(),
      signal: sourceSchema.optional(),
      water: sourceSchema.optional(),
      huts: sourceSchema.optional(),
      area_rules: sourceSchema.optional(),
    }),
  }),
  rules_version: z.string(),
});
export type TourRecommendations = z.infer<typeof tourRecommendationsSchema>;
export type TourReason = TourRecommendations['items'][number]['reasons'][number];
