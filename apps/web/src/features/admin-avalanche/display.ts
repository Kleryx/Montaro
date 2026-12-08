import { ApiError } from '@/lib/api';

/** Codes that have their own translation under `admin.errors`. */
const KNOWN_ERRORS = new Set([
  'source_required',
  'invalid_validity',
  'invalid_published_at',
  'unknown_area',
  'validation_error',
  'forbidden',
  'not_found',
  'unauthorized',
  'network_error',
]);

/** The key of `admin.errors.*` for an API failure; unknown codes use `generic`. */
export function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (KNOWN_ERRORS.has(error.code)) return error.code;
    if (error.status === 403) return 'forbidden';
    if (error.status === 401) return 'unauthorized';
  }
  return 'generic';
}

/** The form field an API error belongs to; `null` for errors about the whole form. */
export function errorField(code: string): 'source' | 'validity' | 'publishedAt' | 'areas' | null {
  switch (code) {
    case 'source_required':
      return 'source';
    case 'invalid_validity':
      return 'validity';
    case 'invalid_published_at':
      return 'publishedAt';
    case 'unknown_area':
      return 'areas';
    default:
      return null;
  }
}

export type BulletinStatus = 'active' | 'scheduled' | 'expired';

/** Where a bulletin stands at `now`, from its period (the same rule as the API). */
export function statusOf(
  bulletin: { valid_from: string; valid_until: string },
  now: Date,
): BulletinStatus {
  const time = now.getTime();
  if (time < new Date(bulletin.valid_from).getTime()) return 'scheduled';
  if (time >= new Date(bulletin.valid_until).getTime()) return 'expired';
  return 'active';
}
