/** Numbers and dates of the new pages (#1483), in the app's language; null stays „necunoscut”. */

function tag(locale: string): string {
  return locale === 'en' ? 'en-GB' : 'ro-RO';
}

export function formatDate(iso: string | null | undefined, locale: string, unknown: string): string {
  if (!iso) return unknown;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return unknown;
  return date.toLocaleDateString(tag(locale), { day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined, locale: string, unknown: string): string {
  if (!iso) return unknown;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return unknown;
  return date.toLocaleString(tag(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** „acum 3 ore”, „ieri”… with Intl.RelativeTimeFormat. */
export function formatAgo(iso: string | null | undefined, locale: string, unknown: string): string {
  if (!iso) return unknown;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return unknown;
  const seconds = Math.round((then - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(tag(locale), { numeric: 'auto' });
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(seconds, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(seconds / 86400), 'day');
  return formatDate(iso, locale, unknown);
}

export function formatKm(meters: number | null | undefined, locale: string, unknown: string): string {
  if (meters == null) return unknown;
  const km = meters / 1000;
  return `${km.toLocaleString(tag(locale), { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

export function formatMeters(meters: number | null | undefined, locale: string, unknown: string): string {
  if (meters == null) return unknown;
  return `${Math.round(meters).toLocaleString(tag(locale))} m`;
}

export function formatDuration(seconds: number | null | undefined, unknown: string): string {
  if (seconds == null) return unknown;
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatWeight(grams: number | null | undefined, locale: string, unknown: string): string {
  if (grams == null) return unknown;
  if (grams < 1000) return `${grams} g`;
  return `${(grams / 1000).toLocaleString(tag(locale), { maximumFractionDigits: 1 })} kg`;
}

export function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return amount.toLocaleString(tag(locale), { style: 'currency', currency });
  } catch {
    return `${amount} ${currency}`;
  }
}

/** The text in the app's language, else Romanian, else any; null when there is none. */
export function pick(text: Record<string, string> | null | undefined, locale: string): string | null {
  if (!text) return null;
  return text[locale] ?? text.ro ?? Object.values(text)[0] ?? null;
}
