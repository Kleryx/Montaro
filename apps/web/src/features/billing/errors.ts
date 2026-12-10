import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'provider_not_configured',
  'provider_unavailable',
  'already_subscribed',
  'plan_required',
  'plan_limit_reached',
  'rate_limited',
  'network_error',
  'csrf_failed',
]);

/** Key under `billing.errors` for an API failure; unknown codes fall back to `generic`. */
export function billingErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (KNOWN.has(error.code)) return error.code;
  if (error.status === 401) return 'unauthorized';
  if (error.status === 503) return 'provider_not_configured';
  if (error.status === 502) return 'provider_unavailable';
  return 'generic';
}
