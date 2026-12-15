import { formatLength, splitDuration } from '@/features/trail-page/format';
import type { TrailDetail } from '@/features/trail-page/api';
import type { Locale } from '@/i18n/routing';

import { hoursMinutes } from './messages';
import { PAGE_MESSAGES } from './pageMessages';

export interface FaqItem {
  question: string;
  answer: string;
}

function numberFormat(locale: Locale) {
  return (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(locale, { ...options, useGrouping: false }).format(value);
}

export function lengthText(meters: number, locale: Locale): string {
  return formatLength(meters, numberFormat(locale));
}

export function durationText(seconds: number): string {
  const { hours, minutes } = splitDuration(seconds);
  return hoursMinutes(hours, minutes);
}

export function metersText(meters: number, locale: Locale): string {
  return `${numberFormat(locale)(Math.round(meters))} m`;
}

/**
 * The introduction of a trail page, written from the known numbers only; `null` when none is
 * known, because then there is nothing true to say.
 */
export function trailIntro(trail: TrailDetail, locale: Locale): string | null {
  const messages = PAGE_MESSAGES[locale];
  const parts: string[] = [];
  if (trail.length_m !== null) parts.push(messages.introLength(lengthText(trail.length_m, locale)));
  if (trail.ascent_m !== null) {
    parts.push(messages.introAscent(metersText(trail.ascent_m, locale)));
  }
  if (trail.duration_s !== null) {
    parts.push(messages.introDuration(durationText(trail.duration_s)));
  }
  if (trail.max_ele_m !== null) {
    parts.push(messages.introMaxEle(metersText(trail.max_ele_m, locale)));
  }
  return parts.length > 0 ? messages.trailIntro(trail.name, parts) : null;
}

/** Questions whose answer is in the data; the others are left out, never answered "unknown". */
export function trailFaq(trail: TrailDetail, locale: Locale): FaqItem[] {
  const messages = PAGE_MESSAGES[locale];
  const items: FaqItem[] = [];
  if (trail.duration_s !== null) {
    const reverse =
      trail.duration_reverse_s !== null && trail.duration_reverse_s !== trail.duration_s
        ? durationText(trail.duration_reverse_s)
        : null;
    items.push({
      question: messages.faqDuration(trail.name),
      answer: messages.faqDurationAnswer(durationText(trail.duration_s), reverse),
    });
  }
  if (trail.effort !== null || trail.sac_scale_max !== null) {
    items.push({
      question: messages.faqDifficulty(trail.name),
      answer: messages.faqDifficultyAnswer(trail.effort, trail.sac_scale_max),
    });
  }
  if (trail.from_name) {
    items.push({
      question: messages.faqStart(trail.name),
      answer: messages.faqStartAnswer(trail.from_name),
    });
  }
  const massifs = trail.areas
    .filter((area) => area.kind === 'massif' && area.name)
    .map((area) => area.name as string);
  if (massifs.length > 0) {
    items.push({
      question: messages.faqMassif(trail.name),
      answer: messages.faqMassifAnswer(messages.joiner(massifs)),
    });
  }
  // Every active trail has a GPX download, so this one needs no fact from the data.
  if (trail.status === 'active') {
    items.push({ question: messages.faqGpx(trail.name), answer: messages.faqGpxAnswer });
  }
  return items;
}

export interface MassifFacts {
  name: string;
  trailCount: number;
  maxEleM: number | null;
  huts: { name: string | null }[];
  longest: { name: string; length_m: number } | null;
}

export function massifIntro(facts: MassifFacts, locale: Locale): string | null {
  const messages = PAGE_MESSAGES[locale];
  const parts: string[] = [];
  if (facts.trailCount > 0) parts.push(messages.massifIntroCount(facts.trailCount));
  if (facts.maxEleM !== null) {
    parts.push(messages.massifIntroMaxEle(metersText(facts.maxEleM, locale)));
  }
  if (facts.huts.length > 0) parts.push(messages.massifIntroHuts(facts.huts.length));
  return parts.length > 0 ? messages.massifIntro(facts.name, parts) : null;
}

export function massifFaq(facts: MassifFacts, locale: Locale): FaqItem[] {
  const messages = PAGE_MESSAGES[locale];
  const items: FaqItem[] = [];
  if (facts.trailCount > 0) {
    items.push({
      question: messages.faqMassifTrails(facts.name),
      answer: messages.faqMassifTrailsAnswer(facts.trailCount),
    });
  }
  if (facts.longest) {
    items.push({
      question: messages.faqMassifLongest(facts.name),
      answer: messages.faqMassifLongestAnswer(
        facts.longest.name,
        lengthText(facts.longest.length_m, locale),
      ),
    });
  }
  if (facts.maxEleM !== null) {
    items.push({
      question: messages.faqMassifHighest(facts.name),
      answer: messages.faqMassifHighestAnswer(metersText(facts.maxEleM, locale)),
    });
  }
  const hutNames = facts.huts.map((hut) => hut.name).filter((name): name is string => !!name);
  if (hutNames.length > 0) {
    items.push({
      question: messages.faqMassifHuts(facts.name),
      answer: messages.faqMassifHutsAnswer(messages.joiner(hutNames.slice(0, 10))),
    });
  }
  return items;
}
