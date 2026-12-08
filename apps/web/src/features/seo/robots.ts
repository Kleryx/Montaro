import type { MetadataRoute } from 'next';

import { routing } from '@/i18n/routing';

import { localePath, siteUrl } from './site';

const PRIVATE_PATHS = ['/account', '/admin', '/api'] as const;

export function buildRobots(): MetadataRoute.Robots {
  const disallow = routing.locales.flatMap((locale) =>
    PRIVATE_PATHS.filter((path) => path !== '/api' || locale === routing.defaultLocale).map(
      (path) => localePath(locale, path),
    ),
  );
  return {
    rules: { userAgent: '*', allow: '/', disallow },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
