import type { useTranslations } from 'use-intl';

type Translate = ReturnType<typeof useTranslations>;

/** Missing data is "unknown", never 0. */
export function formatDistance(t: Translate, meters: number | null, locale: string): string {
  if (meters === null) return t('unknown');
  if (meters >= 1000) {
    return t('units.km', {
      value: (meters / 1000).toLocaleString(locale, { maximumFractionDigits: 2 }),
    });
  }
  return t('units.m', { value: Math.round(meters).toLocaleString(locale) });
}

export function formatMeters(t: Translate, meters: number | null, locale: string): string {
  if (meters === null) return t('unknown');
  return t('units.m', { value: Math.round(meters).toLocaleString(locale) });
}

export function formatDuration(t: Translate, seconds: number | null): string {
  if (seconds === null) return t('unknown');
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours === 0) return t('units.minutes', { minutes });
  return t('units.hoursMinutes', { hours, minutes });
}

export function formatStart(startedAt: number, locale: string): string {
  return new Date(startedAt).toLocaleString(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
}

const KNOWN_TYPES = [
  'hiking',
  'mtb',
  'bicycle',
  'running',
  'ski_touring',
  'snowshoe',
  'via_ferrata',
  'other',
];
const KNOWN_VISIBILITIES = ['private', 'link', 'public'];

export function typeLabel(t: Translate, type: string): string {
  return KNOWN_TYPES.includes(type) ? t(`types.${type}`) : t('unknown');
}

export function visibilityLabel(t: Translate, visibility: string): string {
  return KNOWN_VISIBILITIES.includes(visibility) ? t(`visibility.${visibility}`) : t('unknown');
}

export const STATE_GLYPH = { pending: '⇅', synced: '✓', error: '✕' } as const;
