import type { MetadataRoute } from 'next';

import { trailPageSchema } from '@/features/explore/api';
import { apiFetch } from '@/lib/api';
import { routing } from '@/i18n/routing';

import { collectMassifSlugs } from './massif';
import { massifUrl, trailUrl } from './site';

export const PAGE_LIMIT = 100;
/** The sitemap protocol allows 50,000 URLs in one file. */
export const MAX_URLS = 50_000;

/** Slugs of every active trail, following `next_cursor` until the end or the URL limit. */
export async function collectTrailSlugs(maxSlugs: number): Promise<string[]> {
  const slugs: string[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
    if (cursor) params.set('cursor', cursor);
    const page = await apiFetch(`/api/v1/trails?${params}`, { schema: trailPageSchema });
    for (const item of page.items) {
      if (item.status === 'retired') continue;
      slugs.push(item.slug);
      if (slugs.length >= maxSlugs) return slugs;
    }
    cursor = page.next_cursor;
  } while (cursor);
  return slugs;
}

/** One entry per trail and language, each pointing at its translations. */
export function buildSitemap(slugs: readonly string[]): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];
  for (const slug of slugs) {
    const languages = Object.fromEntries(
      routing.locales.map((locale) => [locale, trailUrl(locale, slug)]),
    );
    for (const locale of routing.locales) {
      entries.push({ url: trailUrl(locale, slug), alternates: { languages } });
    }
  }
  return entries;
}

/** One entry per massif page and language (#1035). */
export function buildMassifSitemap(slugs: readonly string[]): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];
  for (const slug of slugs) {
    const languages = Object.fromEntries(
      routing.locales.map((locale) => [locale, massifUrl(locale, slug)]),
    );
    for (const locale of routing.locales) {
      entries.push({ url: massifUrl(locale, slug), alternates: { languages } });
    }
  }
  return entries;
}

export async function trailSitemap(): Promise<MetadataRoute.Sitemap> {
  const massifs = buildMassifSitemap(await collectMassifSlugs());
  const slugs = await collectTrailSlugs(
    Math.floor((MAX_URLS - massifs.length) / routing.locales.length),
  );
  return [...massifs, ...buildSitemap(slugs)];
}
