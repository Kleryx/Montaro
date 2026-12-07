import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'provider_not_configured',
  'rate_limited',
  'network_error',
  'csrf_failed',
  'not_found',
]);

/** Key under `account-connections.errors` for an API failure; unknown codes fall back to `generic`. */
export function connectionsErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (KNOWN.has(error.code)) return error.code;
  if (error.status === 429) return 'rate_limited';
  if (error.status === 401) return 'unauthorized';
  return 'generic';
}

/** Codes the OAuth callback may put in `?error=`; anything else is shown as `generic`. */
const CALLBACK_ERRORS = new Set([
  'access_denied',
  'invalid_state',
  'provider_not_configured',
  'provider_error',
]);

export function callbackErrorKey(code: string): string {
  return CALLBACK_ERRORS.has(code) ? code : 'generic';
}
