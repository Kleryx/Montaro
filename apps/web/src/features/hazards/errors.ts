import { ApiError } from '@/lib/api';

/** The message key (under `form.errors` or `confirmErrors`) for an API failure. */
export function errorKey(error: unknown, known: readonly string[]): string {
  if (error instanceof ApiError) {
    if (known.includes(error.code)) return error.code;
    if (error.status === 401) return 'unauthorized';
    if (error.status === 403) return 'forbidden';
    if (error.status === 429) return 'rate_limited';
    if (error.status === 0) return 'network_error';
  }
  return 'generic';
}

export const FORM_ERROR_KEYS = [
  'unauthorized',
  'email_not_verified',
  'forbidden',
  'rate_limited',
  'invalid_geometry',
  'outside_coverage',
  'invalid_observed_at',
  'validation_error',
  'network_error',
] as const;

export const CONFIRM_ERROR_KEYS = [
  'unauthorized',
  'email_not_verified',
  'forbidden',
  'rate_limited',
  'already_confirmed',
  'own_hazard',
  'not_found',
  'network_error',
] as const;
