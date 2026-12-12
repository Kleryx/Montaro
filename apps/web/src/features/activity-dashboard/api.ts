import { z } from 'zod';

import type { ActivityType } from '@/features/activities/api';
import { apiFetch } from '@/lib/api';

export const PERIODS = ['week', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];

const totalsSchema = z.object({
  count: z.number(),
  distance_m: z.number(),
  moving_time_s: z.number(),
  ascent_m: z.number(),
});

export const statsSchema = z.object({
  period: z.enum(PERIODS),
  buckets: z.array(totalsSchema.extend({ start: z.string() })),
  totals: totalsSchema,
});
export type Stats = z.infer<typeof statsSchema>;
export type Bucket = Stats['buckets'][number];

const lineSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(z.array(z.number())),
});

export const tracksSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(
    z.object({
      type: z.literal('Feature'),
      properties: z.object({ id: z.string(), type: z.string().nullable() }),
      geometry: lineSchema,
    }),
  ),
  truncated: z.boolean(),
});
export type Tracks = z.infer<typeof tracksSchema>;

export interface DashboardFilters {
  period: Period;
  year: number;
  type: ActivityType | null;
}

/** The interval shown: the chosen year, or the five years up to it when grouping by year. */
export function interval({ period, year }: DashboardFilters): { from: string; to: string } {
  const first = period === 'year' ? year - 4 : year;
  return { from: `${first}-01-01`, to: `${year}-12-31` };
}

function params(filters: DashboardFilters, withPeriod: boolean): string {
  const { from, to } = interval(filters);
  const search = new URLSearchParams({ from, to });
  if (withPeriod) search.set('period', filters.period);
  if (filters.type) search.set('type', filters.type);
  return search.toString();
}

export const statsKey = (filters: DashboardFilters) => ['activity-stats', filters] as const;
export const tracksKey = (filters: DashboardFilters) =>
  ['activity-tracks', interval(filters), filters.type] as const;

export function fetchStats(filters: DashboardFilters, signal?: AbortSignal): Promise<Stats> {
  return apiFetch(`/api/v1/activities/stats?${params(filters, true)}`, { schema: statsSchema, signal });
}

export function fetchTracks(filters: DashboardFilters, signal?: AbortSignal): Promise<Tracks> {
  return apiFetch(`/api/v1/activities/stats/tracks?${params(filters, false)}`, {
    schema: tracksSchema,
    signal,
  });
}
