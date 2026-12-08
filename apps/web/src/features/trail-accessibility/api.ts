import { z } from 'zod';

import { apiFetch } from '@/lib/api';

const lengthByValue = z.object({ value: z.string(), length_m: z.number() });

/** The `accessibility` block of `GET /api/v1/trails/{slug}`. `null` and `unknown` mean "not known". */
export const accessibilitySchema = z.object({
  wheelchair: z.enum(['yes', 'limited', 'no', 'unknown']).catch('unknown'),
  surfaces: z.array(lengthByValue),
  smoothness: z.array(lengthByValue),
  max_incline_pct: z.number().nullable(),
  has_steps: z.boolean().nullable(),
});
export type Accessibility = z.infer<typeof accessibilitySchema>;

const detailSchema = z.object({ accessibility: accessibilitySchema });

export function accessibilityKey(slug: string) {
  return ['trail', slug, 'accessibility'] as const;
}

export async function fetchAccessibility(
  slug: string,
  signal?: AbortSignal,
): Promise<Accessibility> {
  const detail = await apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}`, {
    schema: detailSchema,
    signal,
  });
  return detail.accessibility;
}
