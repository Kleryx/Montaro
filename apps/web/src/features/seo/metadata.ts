import { markingLabel, type Marking } from '@montaro/geo';
import type { Metadata } from 'next';

import { formatLength, splitDuration } from '@/features/trail-page/format';
import type { TrailLoad } from '@/features/trail-page/load';
import type { Locale } from '@/i18n/routing';

import type { MassifLoad } from './massif';
import { hoursMinutes, SEO_MESSAGES } from './messages';
import { PAGE_MESSAGES } from './pageMessages';
import { massifLanguages, massifUrl, trailLanguages, trailUrl } from './site';

/** The facts the title and description are made of; `null` means "unknown" and is left out. */
export interface TrailFacts {
  name: string;
  marking: Marking | null;
  length_m: number | null;
  ascent_m: number | null;
  duration_s: number | null;
}

function formatter(locale: Locale) {
  const intl = new Intl.NumberFormat(locale, { useGrouping: false });
  return (value: number, options?: Intl.NumberFormatOptions) =>
    options
      ? new Intl.NumberFormat(locale, { ...options, useGrouping: false }).format(value)
      : intl.format(value);
}

/** A marking whose shape and colour are both unknown says nothing, so it is left out. */
function knownMarking(marking: Marking | null): Marking | null {
  if (!marking) return null;
  return marking.shape === 'unknown' && marking.color === 'unknown' ? null : marking;
}

/** "{name} – {marking}, {length} | Muntaro"; unknown parts are omitted, never "null". */
export function trailTitle(facts: TrailFacts, locale: Locale): string {
  const messages = SEO_MESSAGES[locale];
  const marking = knownMarking(facts.marking);
  const parts = [
    marking ? markingLabel(marking, locale) : null,
    facts.length_m === null ? null : formatLength(facts.length_m, formatter(locale)),
  ].filter((part): part is string => part !== null);
  const head = parts.length > 0 ? `${facts.name} – ${parts.join(', ')}` : facts.name;
  return `${head} | ${messages.brand}`;
}

/** "Traseu de 9,8 km, 1150 m urcare, durată estimată 4 h 15 min." without the unknown values. */
export function trailDescription(facts: TrailFacts, locale: Locale): string {
  const messages = SEO_MESSAGES[locale];
  const format = formatter(locale);
  const parts: string[] = [];
  if (facts.length_m !== null) {
    parts.push(messages.descriptionLength(formatLength(facts.length_m, format)));
  }
  if (facts.ascent_m !== null) {
    parts.push(messages.descriptionAscent(`${format(Math.round(facts.ascent_m))} m`));
  }
  if (facts.duration_s !== null) {
    const { hours, minutes } = splitDuration(facts.duration_s);
    parts.push(messages.descriptionDuration(hoursMinutes(hours, minutes)));
  }
  return parts.length > 0 ? messages.descriptionSentence(parts) : messages.descriptionFallback;
}

/** `generateMetadata` of the trail page, from the outcome of loading the trail. */
export function buildTrailMetadata(slug: string, locale: Locale, loaded: TrailLoad): Metadata {
  const alternates = { canonical: trailUrl(locale, slug), languages: trailLanguages(slug) };
  if (loaded.kind === 'ok') {
    const facts: TrailFacts = loaded.trail;
    const noindex = loaded.trail.status === 'retired';
    return {
      title: trailTitle(facts, locale),
      description: trailDescription(facts, locale),
      alternates,
      ...(noindex && { robots: { index: false, follow: true } }),
    };
  }
  if (loaded.kind === 'retired') {
    const name = loaded.details.name;
    return {
      ...(name && { title: `${name} | ${SEO_MESSAGES[locale].brand}` }),
      alternates,
      robots: { index: false, follow: true },
    };
  }
  // Missing or unavailable: nothing true to say about the trail, and it must not be indexed.
  return { robots: { index: false, follow: false } };
}

/** `generateMetadata` of a massif page: only an existing massif gets a title and is indexed. */
export function buildMassifMetadata(slug: string, locale: Locale, loaded: MassifLoad): Metadata {
  if (loaded.kind !== 'ok') return { robots: { index: false, follow: false } };
  const messages = PAGE_MESSAGES[locale];
  const { massif, trails } = loaded;
  const count = trails.length > 0 ? trails.length : massif.trail_count > 0 ? massif.trail_count : null;
  const parts: string[] = [];
  if (count !== null) parts.push(messages.massifIntroCount(count));
  if (massif.max_ele_m !== null) {
    parts.push(messages.massifIntroMaxEle(`${Math.round(massif.max_ele_m)} m`));
  }
  if (massif.huts.length > 0) parts.push(messages.massifIntroHuts(massif.huts.length));
  return {
    title: `${messages.massifTitle(massif.name, count)} | ${SEO_MESSAGES[locale].brand}`,
    description:
      parts.length > 0
        ? messages.massifIntro(massif.name, parts)
        : messages.massifDescriptionFallback(massif.name),
    alternates: {
      canonical: massifUrl(locale, slug),
      languages: massifLanguages(slug),
    },
  };
}
