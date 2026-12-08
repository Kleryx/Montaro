import { ApiError } from '@/lib/api';

import type { Severity } from './schemas';

/** Codes the form shows under a field or in the form callout, each with its own translation. */
const KNOWN_ERRORS = new Set([
  'source_required',
  'invalid_validity',
  'invalid_published_at',
  'invalid_geometry',
  'outside_coverage',
  'forbidden',
  'unknown_trail',
  'unknown_area',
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

/** The form field an API error belongs to; `null` for errors about the whole form. */
export function errorField(
  code: string,
): 'source' | 'validity' | 'publishedAt' | 'geometry' | 'targets' | null {
  switch (code) {
    case 'source_required':
      return 'source';
    case 'invalid_validity':
      return 'validity';
    case 'invalid_published_at':
      return 'publishedAt';
    case 'invalid_geometry':
    case 'outside_coverage':
    case 'forbidden':
      return 'geometry';
    case 'unknown_trail':
    case 'unknown_area':
      return 'targets';
    default:
      return null;
  }
}

/** Banner variant for a severity (`Callout` has the same three). */
export const BANNER_VARIANT: Record<Severity, 'info' | 'warning' | 'critical'> = {
  info: 'info',
  warning: 'warning',
  critical: 'critical',
};

/** An ISO instant as the value of a `datetime-local` input (local time, minutes). */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The value of a `datetime-local` input as an ISO instant (UTC), or `null` when empty or invalid. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}
