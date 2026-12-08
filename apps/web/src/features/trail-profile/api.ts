import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import type { Direction } from '@/features/trail-page/context';

/** `GET /api/v1/trails/{slug}/profile` (contract in issue #76). `null` elevation = unknown. */
export const profileSchema = z.object({
  direction: z.enum(['forward', 'reverse']),
  sample_interval_m: z.number(),
  distances_m: z.array(z.number()),
  elevations_m: z.array(z.number().nullable()),
  parts: z.array(z.object({ start_index: z.number(), end_index: z.number() })),
  ascent_m: z.number().nullable(),
  descent_m: z.number().nullable(),
  steepest: z.array(z.object({ start_m: z.number(), end_m: z.number(), grade_pct: z.number() })),
});
export type TrailProfile = z.infer<typeof profileSchema>;

export function profileKey(slug: string, direction: Direction) {
  return ['trail', slug, 'profile', direction] as const;
}

export function fetchProfile(
  slug: string,
  direction: Direction,
  signal?: AbortSignal,
): Promise<TrailProfile> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/profile?direction=${direction}`, {
    schema: profileSchema,
    signal,
  });
}
