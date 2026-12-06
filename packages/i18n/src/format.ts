/** Locale-aware formatting. Every formatter returns `null` for `null` (the UI shows "unknown"). */

export type AppLocale = 'ro' | 'en';

const INTL_LOCALE: Record<AppLocale, string> = { ro: 'ro-RO', en: 'en-GB' };
export const DEFAULT_TIME_ZONE = 'Europe/Bucharest';

export function formatNumber(
  value: number | null,
  locale: AppLocale,
  options: Intl.NumberFormatOptions = {},
): string | null {
  if (value === null) return null;
  return new Intl.NumberFormat(INTL_LOCALE[locale], { useGrouping: 'always', ...options }).format(
    value,
  );
}

/** "850 m" under 1 km, "12,4 km" up to 100 km, "123 km" from 100 km. */
export function formatDistance(meters: number | null, locale: AppLocale): string | null {
  if (meters === null) return null;
  if (Math.round(meters) < 1000) return `${formatNumber(Math.round(meters), locale)} m`;
  const km = meters / 1000;
  const digits = km < 100 ? 1 : 0;
  return `${formatNumber(km, locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })} km`;
}

/** "2.505 m" (ro) / "2,505 m" (en). */
export function formatElevation(meters: number | null, locale: AppLocale): string | null {
  if (meters === null) return null;
  return `${formatNumber(Math.round(meters), locale)} m`;
}

/** Rounded to 5 minutes: "45 min", "4 h 30 min", "3 h". */
export function formatDuration(seconds: number | null): string | null {
  if (seconds === null) return null;
  const minutes = Math.round(seconds / 300) * 5;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

type DateInput = Date | string | number;

/** "6 decembrie 2026" / "6 December 2026". */
export function formatDate(
  value: DateInput | null,
  locale: AppLocale,
  timeZone: string = DEFAULT_TIME_ZONE,
): string | null {
  if (value === null) return null;
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(new Date(value));
}

/** 24-hour time: "16:42". */
export function formatTime(
  value: DateInput | null,
  locale: AppLocale,
  timeZone: string = DEFAULT_TIME_ZONE,
): string | null {
  if (value === null) return null;
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(value));
}
