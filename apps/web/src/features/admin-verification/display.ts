import { ApiError } from '@/lib/api';

const KNOWN_ERRORS = new Set([
  'validation_error',
  'forbidden',
  'not_found',
  'verification_not_found',
  'trail_retired',
  'network_error',
]);

/** Key under `admin.errors.*` for a failed request. */
export function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (KNOWN_ERRORS.has(error.code)) return error.code;
  if (error.status === 403) return 'forbidden';
  if (error.status === 404) return 'not_found';
  return 'generic';
}
