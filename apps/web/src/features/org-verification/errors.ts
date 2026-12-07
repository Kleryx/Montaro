import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'forbidden',
  'email_not_verified',
  'pending_request_exists',
  'request_already_decided',
  'invalid_scope',
  'validation_error',
  'rate_limited',
  'network_error',
  'csrf_failed',
  'not_found',
]);

/** Key under `org-verification.errors` for an API failure; unknown codes become `generic`. */
export function orgErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (KNOWN.has(error.code)) return error.code;
  if (error.status === 401) return 'unauthorized';
  return 'generic';
}
