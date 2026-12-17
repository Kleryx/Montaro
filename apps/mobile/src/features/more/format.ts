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

type AgoUnit = 'second' | 'minute' | 'hour' | 'day';

// Hermes pe Android nu are Intl.RelativeTimeFormat: fără el, „acum 3 ore” se scrie de mână.
const AGO_UNITS: Record<string, Record<AgoUnit, [string, string]>> = {
  ro: {
    second: ['secundă', 'secunde'],
    minute: ['minut', 'minute'],
    hour: ['oră', 'ore'],
    day: ['zi', 'zile'],
  },
  en: {
    second: ['second', 'seconds'],
    minute: ['minute', 'minutes'],
    hour: ['hour', 'hours'],
    day: ['day', 'days'],
  },
};

function agoText(value: number, unit: AgoUnit, locale: string): string {
  const en = locale === 'en';
  if (unit === 'day' && value === -1) return en ? 'yesterday' : 'ieri';
  if (unit === 'day' && value === 1) return en ? 'tomorrow' : 'mâine';
  if (value === 0) return en ? 'now' : 'acum';
  const n = Math.abs(value);
  const [one, many] = AGO_UNITS[en ? 'en' : 'ro'][unit];
  // În română, de la 20 în sus se spune „20 de minute”.
  const count = n === 1 ? `${en ? 1 : unit === 'hour' || unit === 'second' ? 'o' : 'un'} ${one}` : `${n}${!en && n % 100 >= 20 ? ' de' : ''} ${many}`;
  if (en) return value < 0 ? `${count} ago` : `in ${count}`;
  return value < 0 ? `acum ${count}` : `peste ${count}`;
}

function relative(value: number, unit: AgoUnit, locale: string): string {
  if (typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function') {
    return new Intl.RelativeTimeFormat(tag(locale), { numeric: 'auto' }).format(value, unit);
  }
  return agoText(value, unit, locale);
}

/** „acum 3 ore”, „ieri”… with Intl.RelativeTimeFormat when the engine has it. */
export function formatAgo(iso: string | null | undefined, locale: string, unknown: string): string {
  if (!iso) return unknown;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return unknown;
  const seconds = Math.round((then - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return relative(seconds, 'second', locale);
  if (abs < 3600) return relative(Math.round(seconds / 60), 'minute', locale);
  if (abs < 86400) return relative(Math.round(seconds / 3600), 'hour', locale);
  if (abs < 86400 * 30) return relative(Math.round(seconds / 86400), 'day', locale);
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
