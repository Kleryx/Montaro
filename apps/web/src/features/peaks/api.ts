import { z } from 'zod';

import { apiFetch } from '@/lib/api';

const poiSchema = z.object({
  id: z.string(),
  name: z.string(),
  ele_m: z.number().nullable(),
  geometry: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) }),
});

export const peaksSchema = z.object({
  items: z.array(
    z.object({
      poi: poiSchema,
      first_reached_at: z.string(),
      last_reached_at: z.string(),
      count: z.number(),
    }),
  ),
});
export type ReachedPeaks = z.infer<typeof peaksSchema>;
export type ReachedPeak = ReachedPeaks['items'][number];

export const peaksKey = (year: number | null) => ['my-peaks', year] as const;

export function fetchPeaks(year: number | null, signal?: AbortSignal): Promise<ReachedPeaks> {
  const query = year === null ? '' : `?year=${year}`;
  return apiFetch(`/api/v1/me/peaks${query}`, { schema: peaksSchema, signal });
}

export const ACHIEVEMENT_TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'special'] as const;
export type AchievementTier = (typeof ACHIEVEMENT_TIERS)[number];
export const ACHIEVEMENT_UNITS = ['count', 'km', 'm', 'h', 'weeks', 'months', 'years'] as const;
export type AchievementUnit = (typeof ACHIEVEMENT_UNITS)[number];

export const achievementsSchema = z.object({
  unlocked: z.number(),
  total: z.number(),
  items: z.array(
    z.object({
      id: z.string(),
      group: z.string(),
      tier: z.enum(ACHIEVEMENT_TIERS),
      unit: z.enum(ACHIEVEMENT_UNITS),
      target: z.number(),
      current: z.number(),
      unlocked_at: z.string().nullable(),
      is_new: z.boolean(),
    }),
  ),
});
export type MyAchievements = z.infer<typeof achievementsSchema>;
export type MyAchievement = MyAchievements['items'][number];

export const achievementsKey = ['my-achievements'] as const;

export function fetchAchievements(signal?: AbortSignal): Promise<MyAchievements> {
  return apiFetch('/api/v1/me/achievements', { schema: achievementsSchema, signal });
}
