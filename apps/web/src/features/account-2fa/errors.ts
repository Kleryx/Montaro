import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'invalid_code',
  'invalid_credentials',
  'rate_limited',
  'totp_setup_expired',
  'totp_already_enabled',
  'totp_not_enabled',
  'provider_not_configured',
  'unauthorized',
  'network_error',
  'csrf_failed',
]);

const DEFAULT_RETRY_MINUTES = 15;

/** Key under `account-2fa.errors` for an API failure; unknown codes fall back to `generic`. */
export function errorKey(error: unknown): string {
  if (error instanceof ApiError && KNOWN.has(error.code)) return error.code;
  return 'generic';
}

/** Minutes shown in the "too many wrong codes" message (the limit window is 15 minutes). */
export function retryMinutes(error: unknown): number {
  if (error instanceof ApiError) {
    const seconds = Number(error.details['retry_after']);
    if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds / 60);
  }
  return DEFAULT_RETRY_MINUTES;
}
