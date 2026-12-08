import { ApiError } from '@/lib/api';

/** Codes with their own translation under `errors.*`. */
const KNOWN_ERRORS = new Set([
  'invalid_name',
  'name_taken',
  'invalid_geometry',
  'outside_coverage',
  'area_too_large',
  'not_editable',
  'forbidden',
  'not_found',
  'unauthorized',
  'network_error',
]);

/** The key of `errors.*` for an API failure; unknown codes use `generic`. */
export function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (KNOWN_ERRORS.has(error.code)) return error.code;
    if (error.status === 403) return 'forbidden';
    if (error.status === 401) return 'unauthorized';
  }
  return 'generic';
}

/** The form part an API error belongs to; `null` for errors about the whole form. */
export function errorField(code: string): 'name' | 'geometry' | null {
  switch (code) {
    case 'invalid_name':
    case 'name_taken':
      return 'name';
    case 'invalid_geometry':
    case 'outside_coverage':
    case 'area_too_large':
      return 'geometry';
    default:
      return null;
  }
}
