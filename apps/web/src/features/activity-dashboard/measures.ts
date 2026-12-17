import { type ActivitySummary, type ActivityType } from '@/features/activities/api';

import type { Bucket } from './api';

export const MEASURES = ['distance_m', 'moving_time_s', 'ascent_m'] as const;
export type Measure = (typeof MEASURES)[number];

// The API groups by the day in Romania, so the same day is used here.
const DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The activities that started between two days (`YYYY-MM-DD`), both included. */
export function within(items: ActivitySummary[], from: string, to: string): ActivitySummary[] {
  return items.filter((item) => {
    const day = DAY.format(new Date(item.started_at));
    return day >= from && day <= to;
  });
}

/**
 * The starts of the buckets that have activities, but none with a known value. The API counts an
 * unknown value as 0 in its sums, so without this the chart would show a 0 nobody measured.
 */
export function unknownBuckets(
  items: ActivitySummary[],
  buckets: Bucket[],
  measure: Measure,
): ReadonlySet<string> {
  const seen = new Map<string, boolean>();
  for (const item of items) {
    const day = DAY.format(new Date(item.started_at));
    const start = buckets.findLast((bucket) => bucket.start <= day)?.start;
    if (start) seen.set(start, (seen.get(start) ?? false) || item[measure] !== null);
  }
  return new Set([...seen].filter(([, known]) => !known).map(([start]) => start));
}

/** How many activities of each type, the most frequent first. */
export function byType(items: ActivitySummary[]): { type: ActivityType; count: number }[] {
  const counts = new Map<ActivityType, number>();
  for (const { type } of items) counts.set(type, (counts.get(type) ?? 0) + 1);
  return [...counts].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
}

/** The activity with the largest known value, or `null` when none has it. */
export function largest(
  items: ActivitySummary[],
  field: Measure | 'max_ele_m',
): { activity: ActivitySummary; value: number } | null {
  let best: { activity: ActivitySummary; value: number } | null = null;
  for (const activity of items) {
    const value = activity[field];
    if (value !== null && value > (best?.value ?? -Infinity)) best = { activity, value };
  }
  return best;
}
