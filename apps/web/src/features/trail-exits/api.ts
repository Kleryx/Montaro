import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const EXIT_CATEGORIES = ['place', 'alpine_hut', 'road'] as const;
export type ExitCategory = (typeof EXIT_CATEGORIES)[number];

const lineStringSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(z.tuple([z.number(), z.number()]).rest(z.number())),
});
export type ExitGeometry = z.infer<typeof lineStringSchema>;

export const exitItemSchema = z.object({
  at_distance_m: z.number(),
  to: z.object({ name: z.string().nullable(), category: z.enum(EXIT_CATEGORIES) }),
  length_m: z.number().nullable(),
  duration_s: z.number().nullable(),
  ascent_m: z.number().nullable(),
  geometry: lineStringSchema,
});
export type ExitItem = z.infer<typeof exitItemSchema>;

/**
 * `GET /api/v1/trails/{slug}/exits`: `200` with the computed variants or `202` while they are
 * being computed. `null` values mean "unknown". `404` and `410` are handled like the trail page.
 */
export const exitsSchema = z.union([
  z.object({
    computed_at: z.string(),
    items: z.array(exitItemSchema),
    notice: z.literal('computed_unverified'),
  }),
  z.object({ status: z.literal('computing') }),
]);
export type ExitsResponse = z.infer<typeof exitsSchema>;

export function isComputing(response: ExitsResponse): response is { status: 'computing' } {
  return 'status' in response;
}

export function exitsKey(slug: string) {
  return ['trail-exits', slug] as const;
}

export function fetchExits(slug: string, signal?: AbortSignal): Promise<ExitsResponse> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/exits`, {
    schema: exitsSchema,
    signal,
  });
}

/** Seconds between retries while the server answers `202`. */
export const RETRY_INTERVAL_MS = 10_000;
/** Retries after the first `202`, then the section gives up. */
export const MAX_RETRIES = 6;
