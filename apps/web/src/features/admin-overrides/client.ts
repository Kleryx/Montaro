import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import {
  type OverrideField,
  type OverrideValue,
  overrideListSchema,
  overrideSchema,
  reviewPageSchema,
  trailSchema,
  trailSearchSchema,
} from './schemas';

export const overridesKey = (slug: string) => ['admin', 'overrides', slug] as const;
export const trailKey = (slug: string) => ['admin', 'overrides', 'trail', slug] as const;
export const reviewKey = ['admin', 'overrides', 'needs_review'] as const;

const slugPath = (slug: string) => `/api/v1/admin/trails/${encodeURIComponent(slug)}/overrides`;

export function searchTrails(q: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ q, types: 'trail', limit: '8' });
  return apiFetch(`/api/v1/search?${params.toString()}`, { schema: trailSearchSchema, signal });
}

export function getTrail(slug: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}`, { schema: trailSchema, signal });
}

export function listOverrides(slug: string, signal?: AbortSignal) {
  return apiFetch(slugPath(slug), { schema: overrideListSchema, signal });
}

export interface OverrideInput {
  value: OverrideValue;
  reason: string;
  source_url: string | null;
}

export function putOverride(slug: string, field: OverrideField, input: OverrideInput) {
  return apiFetch(`${slugPath(slug)}/${field}`, {
    method: 'PUT',
    body: input,
    schema: overrideSchema,
  });
}

export function deleteOverride(slug: string, field: OverrideField) {
  return apiFetch(`${slugPath(slug)}/${field}`, { method: 'DELETE', schema: z.unknown() });
}

export function listNeedsReview(cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ status: 'needs_review' });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/admin/overrides?${params.toString()}`, {
    schema: reviewPageSchema,
    signal,
  });
}

export function confirmOverride(id: string) {
  return apiFetch(`/api/v1/admin/overrides/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    schema: overrideSchema,
  });
}
