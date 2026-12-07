import { ApiError } from '@/lib/api';

const KNOWN = new Set(['privacy_zone_limit', 'not_found', 'network_error', 'rate_limited']);

/** Key under `account-privacy.errors` for an API failure; unknown codes fall back to `generic`. */
export function privacyErrorKey(error: unknown): string {
  if (error instanceof ApiError && KNOWN.has(error.code)) return error.code;
  return 'generic';
}
