'use client';

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { ApiError, apiFetch } from './api';

export const entitlementsSchema = z.object({
  plan: z.string(),
  features: z.array(z.string()),
  limits: z.record(z.string(), z.number().nullable()),
  valid_until: z.string().nullable(),
});
export type Entitlements = z.infer<typeof entitlementsSchema>;

export const entitlementsKey = ['billing', 'entitlements'] as const;

export function fetchEntitlements(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/entitlements', { schema: entitlementsSchema, signal });
}

/**
 * The plan, features and limits of the signed-in user. Only for comfort (hiding or replacing a
 * button): the API checks the plan again on every call.
 */
export function useEntitlements() {
  const query = useQuery({
    queryKey: entitlementsKey,
    queryFn: ({ signal }) => fetchEntitlements(signal),
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });
  const data = query.data;
  return {
    ...query,
    plan: data?.plan ?? null,
    isPlus: data !== undefined && data.plan !== 'free',
    has: (feature: string) => data?.features.includes(feature) ?? false,
    limit: (name: string) => data?.limits[name] ?? null,
  };
}
