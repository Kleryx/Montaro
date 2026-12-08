import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

import {
  adminVerificationSchema,
  type AdminVerification,
  trailSearchSchema,
  type VerificationInput,
  verifiedPageSchema,
} from './schemas';

export const listKey = ['admin', 'trail-verifications'] as const;
export const currentKey = (slug: string) => ['admin', 'trail-verification', slug] as const;

const slugPath = (slug: string) => `/api/v1/admin/trails/${encodeURIComponent(slug)}/verification`;

export function searchTrails(q: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ q, types: 'trail', limit: '8' });
  return apiFetch(`/api/v1/search?${params.toString()}`, { schema: trailSearchSchema, signal });
}

/** The verification of a trail, or `null` when it has none (404 `verification_not_found`). */
export async function getVerification(
  slug: string,
  signal?: AbortSignal,
): Promise<AdminVerification | null> {
  try {
    return await apiFetch(slugPath(slug), { schema: adminVerificationSchema, signal });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'verification_not_found') return null;
    throw error;
  }
}

export function putVerification(slug: string, input: VerificationInput) {
  return apiFetch(slugPath(slug), {
    method: 'PUT',
    body: input,
    schema: adminVerificationSchema,
  });
}

export function deleteVerification(slug: string) {
  return apiFetch(slugPath(slug), { method: 'DELETE', schema: z.unknown() });
}

export function listVerified(cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/admin/trail-verifications?${params.toString()}`, {
    schema: verifiedPageSchema,
    signal,
  });
}
