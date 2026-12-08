import { z } from 'zod';

export const insightRowSchema = z.object({
  area_id: z.string(),
  area_name: z.string().nullable(),
  trail_id: z.string(),
  trail_name: z.string().nullable(),
  week_start: z.string(),
  visits: z.number().int(),
  users: z.number().int(),
});
export type InsightRow = z.infer<typeof insightRowSchema>;

export const insightsSchema = z.object({
  min_users: z.number().int(),
  items: z.array(insightRowSchema),
});

export interface InsightFilters {
  /** Empty means every area the viewer may see. */
  area_id: string;
  /** `YYYY-MM-DD` as typed in the date input; empty means no limit. */
  from: string;
  to: string;
}

export const EMPTY_FILTERS: InsightFilters = { area_id: '', from: '', to: '' };

export interface WeekTotal {
  week_start: string;
  visits: number;
}

/** Visits per week over the given rows (users are distinct per trail, so they are not summed). */
export function weeklyTotals(rows: InsightRow[]): WeekTotal[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.week_start, (totals.get(row.week_start) ?? 0) + row.visits);
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week_start, visits]) => ({ week_start, visits }));
}
