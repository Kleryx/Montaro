import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'invalid_credentials',
  'weak_password',
  'email_taken',
  'email_mismatch',
  'rate_limited',
  'network_error',
  'csrf_failed',
  'not_found',
]);

/** Key under `account.errors` for an API failure; unknown codes fall back to `generic`. */
export function accountErrorKey(error: unknown): string {
  if (error instanceof ApiError && KNOWN.has(error.code)) return error.code;
  return 'generic';
}
