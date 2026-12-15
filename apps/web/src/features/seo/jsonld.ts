import type { TrailDetail } from '@/features/trail-page/api';
import type { Locale } from '@/i18n/routing';

import { PAGE_MESSAGES } from './pageMessages';
import type { FaqItem } from './text';
import { trailDescription } from './metadata';
import { localePath, massifUrl, siteUrl, trailUrl } from './site';
import { massifSlug } from './massif';

type JsonLd = Record<string, unknown>;

export interface Crumb {
  name: string;
  url: string;
}

export function breadcrumbList(crumbs: readonly Crumb[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  };
}

export function faqPage(items: readonly FaqItem[]): JsonLd | null {
  if (items.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

/** The trail as a tourist attraction; only known values are written, and it states no safety. */
export function trailEntity(trail: TrailDetail, locale: Locale): JsonLd {
  const properties: JsonLd[] = [];
  const add = (name: string, value: number | null, unitCode: string) => {
    if (value === null) return;
    properties.push({ '@type': 'PropertyValue', name, value: Math.round(value), unitCode });
  };
  add('length', trail.length_m, 'MTR');
  add('ascent', trail.ascent_m, 'MTR');
  add('maxElevation', trail.max_ele_m, 'MTR');
  add('duration', trail.duration_s, 'SEC');
  const start = trail.start as { coordinates?: number[] } | null;
  const [lon, lat] = start?.coordinates ?? [];
  return {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    name: trail.name,
    url: trailUrl(locale, trail.slug),
    description: trailDescription(trail, locale),
    touristType: 'Hiking',
    inLanguage: locale,
    ...(lon !== undefined &&
      lat !== undefined && { geo: { '@type': 'GeoCoordinates', latitude: lat, longitude: lon } }),
    ...(properties.length > 0 && { additionalProperty: properties }),
  };
}

/** Home, trails, (massif,) trail. */
export function trailCrumbs(trail: TrailDetail, locale: Locale): Crumb[] {
  const messages = PAGE_MESSAGES[locale];
  const crumbs: Crumb[] = [
    { name: messages.breadcrumbHome, url: `${siteUrl()}${localePath(locale, '/')}` },
    { name: messages.breadcrumbTrails, url: `${siteUrl()}${localePath(locale, '/explore')}` },
  ];
  const massif = trail.areas.find((area) => area.kind === 'massif' && area.name);
  if (massif?.name) {
    const slug = massifSlug(massif.name);
    if (slug) crumbs.push({ name: massif.name, url: massifUrl(locale, slug) });
  }
  crumbs.push({ name: trail.name, url: trailUrl(locale, trail.slug) });
  return crumbs;
}
