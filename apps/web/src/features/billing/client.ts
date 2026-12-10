import { apiFetch } from '@/lib/api';

import { checkoutSchema, plansSchema, portalSchema } from './schemas';

export { entitlementsKey, fetchEntitlements } from '@/lib/entitlements';

export const plansKey = ['billing', 'plans'] as const;

export function fetchPlans(signal?: AbortSignal) {
  return apiFetch('/api/v1/billing/plans', { schema: plansSchema, signal });
}

export function startCheckout(planId: string) {
  return apiFetch('/api/v1/billing/checkout', {
    method: 'POST',
    body: { plan_id: planId },
    schema: checkoutSchema,
  });
}

export function openPortal() {
  return apiFetch('/api/v1/billing/portal', { method: 'POST', schema: portalSchema });
}
