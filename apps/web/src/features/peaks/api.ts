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
