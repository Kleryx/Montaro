import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** The running fields of `GET /api/v1/trails/{slug}`; `null` means "not known". */
const runningSchema = z.object({
  duration_running_s: z.number().nullable().optional(),
  length_m: z.number().nullable(),
});
export type RunningData = { durationS: number | null; lengthM: number | null };

export function runningKey(slug: string) {
  return ['trail', slug, 'running'] as const;
}

export async function fetchRunning(slug: string, signal?: AbortSignal): Promise<RunningData> {
  const detail = await apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}`, {
    schema: runningSchema,
    signal,
  });
  return { durationS: detail.duration_running_s ?? null, lengthM: detail.length_m };
}
