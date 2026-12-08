import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

export const METHODS = ['field', 'official_source'] as const;
export type VerificationMethod = (typeof METHODS)[number];

/** `GET /api/v1/trails/{slug}/verification`; `stale`: the trail changed after the verification. */
export const verificationSchema = z.object({
  verified_at: z.string(),
  method: z.enum(METHODS),
  source_url: z.string().nullable(),
  stale: z.boolean(),
});
export type Verification = z.infer<typeof verificationSchema>;

export function verificationKey(slug: string) {
  return ['trail-verification', slug] as const;
}

/** The verification of a trail, or `null` when the trail has none (404). */
export async function fetchVerification(
  slug: string,
  signal?: AbortSignal,
): Promise<Verification | null> {
  try {
    return await apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/verification`, {
      schema: verificationSchema,
      signal,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** The `https` address of a source and its host, or `null` for anything else. */
export function safeSource(url: string | null): { href: string; host: string } | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname
      ? { href: parsed.href, host: parsed.hostname }
      : null;
  } catch {
    return null;
  }
}

/** A `YYYY-MM-DD` day as a date that formats the same in every time zone. */
export function dayToDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}
