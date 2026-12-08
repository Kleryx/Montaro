import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const recordsSchema = z.object({
  trail: z.object({ slug: z.string(), name: z.string() }).nullable(),
  this_moving_time_s: z.number().nullable(),
  best_moving_time_s: z.number().nullable(),
  rank_among_own: z.number().nullable(),
  total_on_trail: z.number(),
  previous_best_s: z.number().nullable(),
});
export type ActivityRecords = z.infer<typeof recordsSchema>;

export const recordsKey = (activityId: string) => ['activity-records', activityId] as const;

export function fetchRecords(activityId: string, signal?: AbortSignal): Promise<ActivityRecords> {
  return apiFetch(`/activities/${activityId}/records`, { schema: recordsSchema, signal });
}
