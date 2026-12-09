import { ApiError } from '@/lib/api';

const KNOWN = [
  'email_not_verified',
  'rate_limited',
  'validation_error',
  'file_too_large',
  'unsupported_media_type',
  'upload_not_found',
] as const;

/** The key of `errors.*` that explains a failed contribution. */
export function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'unknown';
  if (error.status === 401 || error.code === 'unauthorized') return 'unauthorized';
  if (error.status === 429) return 'rate_limited';
  const known = KNOWN.find((code) => code === error.code);
  if (known) return known;
  if (error.status === 413) return 'file_too_large';
  if (error.status === 415) return 'unsupported_media_type';
  if (error.status === 403 && error.code === 'email_not_verified') return 'email_not_verified';
  return 'unknown';
}
