import { routing, type Locale } from '@/i18n/routing';

/** Public origin of the web app (`WEB_URL`), without a trailing slash. */
export function siteUrl(): string {
  return (process.env.WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
}

/** Path of `path` (starting with `/`) in `locale`; the default locale has no prefix. */
export function localePath(locale: Locale, path: string): string {
  const clean = path === '/' ? '' : path;
  return locale === routing.defaultLocale ? clean || '/' : `/${locale}${clean}`;
}

export function trailPath(locale: Locale, slug: string): string {
  return localePath(locale, `/trails/${encodeURIComponent(slug)}`);
}

export function trailUrl(locale: Locale, slug: string): string {
  return `${siteUrl()}${trailPath(locale, slug)}`;
}

/** `alternates.languages` of a trail: every locale, plus `x-default` for the default one. */
export function trailLanguages(slug: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of routing.locales) languages[locale] = trailUrl(locale, slug);
  languages['x-default'] = trailUrl(routing.defaultLocale, slug);
  return languages;
}

export function toLocale(value: string): Locale {
  return (routing.locales as readonly string[]).includes(value)
    ? (value as Locale)
    : routing.defaultLocale;
}

export function massifPath(locale: Locale, slug: string): string {
  return localePath(locale, `/trails/massif/${encodeURIComponent(slug)}`);
}

export function massifUrl(locale: Locale, slug: string): string {
  return `${siteUrl()}${massifPath(locale, slug)}`;
}

/** `alternates.languages` of a massif page, like `trailLanguages`. */
export function massifLanguages(slug: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of routing.locales) languages[locale] = massifUrl(locale, slug);
  languages['x-default'] = massifUrl(routing.defaultLocale, slug);
  return languages;
}
