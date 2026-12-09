import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'not_connected',
  'provider_not_configured',
  'provider_unavailable',
  'reconnect_required',
  'unsupported_activity',
  'invalid_course',
  'not_found',
  'trail_retired',
  'network_error',
  'rate_limited',
]);

/** Key under `device-send.errors` for an API failure; unknown codes fall back to `generic`. */
export function sendErrorKey(error: unknown): string {
  if (error instanceof ApiError && KNOWN.has(error.code)) return error.code;
  return 'generic';
}
