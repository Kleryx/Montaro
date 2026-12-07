'use client';

import { UnknownValue } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { ApiError } from '@/lib/api';

import type { OverrideValue } from './schemas';

/** A field value as text: yes/no for flags, „necunoscut” when missing. */
export function ValueText({ value }: { value: OverrideValue | undefined }) {
  const t = useTranslations('admin-overrides');
  if (value === null || value === undefined || value === '') {
    return <UnknownValue label={t('values.unknown')} />;
  }
  if (typeof value === 'boolean') return <>{value ? t('values.yes') : t('values.no')}</>;
  return <span className="break-words whitespace-pre-line">{value}</span>;
}

const KNOWN_ERRORS = new Set(['invalid_override_value', 'forbidden', 'not_found', 'network_error']);

/** Key under `errors.*` for a failed request. */
export function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (KNOWN_ERRORS.has(error.code)) return error.code;
  if (error.status === 403) return 'forbidden';
  if (error.status === 404) return 'not_found';
  return 'generic';
}
