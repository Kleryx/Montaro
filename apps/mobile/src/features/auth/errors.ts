import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'invalid_credentials',
  'email_not_verified',
  'rate_limited',
  'weak_password',
  'network_error',
  'oauth_state_invalid',
  'oauth_token_invalid',
  'provider_not_configured',
  'oauth_email_missing',
  'oauth_provider_error',
]);

/** Key in the `mobile-auth` namespace of the message shown for a failed request. */
export function errorKey(error: unknown): string {
  if (error instanceof ApiError && KNOWN.has(error.code)) return `errors.${error.code}`;
  return 'errors.generic';
}
