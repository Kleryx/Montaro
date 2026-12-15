import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const ENTITLEMENTS_QUERY_KEY = ['billing', 'entitlements'] as const;

export const entitlementsSchema = z.object({
  plan: z.string(),
  valid_until: z.string().nullable(),
  source: z.string().nullable().optional(),
});
export type MyEntitlements = z.infer<typeof entitlementsSchema>;

export const storeSubscriptionSchema = z.object({
  active: z.boolean(),
  store: z.string().nullable().optional(),
  plan_id: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  will_renew: z.boolean().nullable().optional(),
  billing_issue: z.boolean().optional(),
});
export type StoreSubscription = z.infer<typeof storeSubscriptionSchema>;

export function fetchEntitlements(signal?: AbortSignal): Promise<MyEntitlements> {
  return apiFetch('/api/v1/me/entitlements', { schema: entitlementsSchema, signal });
}

/** Asks the API to read the store purchase from RevenueCat now, without waiting for the webhook. */
export function syncStoreSubscription(): Promise<StoreSubscription> {
  return apiFetch('/api/v1/billing/store/sync', { method: 'POST', schema: storeSubscriptionSchema });
}
