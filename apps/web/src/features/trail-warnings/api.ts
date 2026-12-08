import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** One active official warning, as `GET /api/v1/trails/{slug}/weather-warnings` returns it. */
export const warningSchema = z.object({
  event: z.string(),
  level: z.enum(['yellow', 'orange', 'red']),
  onset: z.string().nullable(),
  expires: z.string().nullable(),
  description: z.string().nullable(),
  area_desc: z.string().nullable(),
  source: z.string(),
  url: z.string().nullable(),
});
export type Warning = z.infer<typeof warningSchema>;

export const warningsSchema = z.object({ items: z.array(warningSchema) });

export function warningsKey(slug: string, locale: string) {
  return ['trail-warnings', slug, locale] as const;
}

export function fetchWarnings(slug: string, locale: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ locale });
  return apiFetch(
    `/api/v1/trails/${encodeURIComponent(slug)}/weather-warnings?${params.toString()}`,
    { schema: warningsSchema, signal },
  );
}
