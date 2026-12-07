import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'invalid_credentials',
  'export_rate_limited',
  'deletion_already_scheduled',
  'rate_limited',
  'network_error',
  'csrf_failed',
  'not_found',
]);

/** Key under `account-data.errors` for an API failure; unknown codes fall back to `generic`. */
export function accountDataErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (KNOWN.has(error.code)) return error.code;
  if (error.status === 401) return 'unauthorized';
  return 'generic';
}
