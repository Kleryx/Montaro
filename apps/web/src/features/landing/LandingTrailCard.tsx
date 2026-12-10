'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge } from '@montaro/ui';
import Image from 'next/image';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import type { TrailSummary } from '@/features/explore/api';
import { Link } from '@/i18n/navigation';

import { CardSaveButton } from './CardSaveButton';

/** The massif of a trail; without one, the first named area; without that, `null`. */
export function areaOf(trail: TrailSummary): string | null {
  const named = trail.areas.filter((area) => area.name?.trim());
  return (named.find((area) => area.kind === 'massif') ?? named[0])?.name ?? null;
}

/** The estimated time as a range rounded to half hours: 2 h 40 min is "~2.5–3 h" (#660). */
export function durationRange(seconds: number): { from: number; to: number } {
  const hours = seconds / 3600;
  const from = Math.max(0.5, Math.floor(hours * 2) / 2);
  const to = Math.max(0.5, Math.ceil(hours * 2) / 2);
  return { from, to };
}

/**
 * One card of the trail row (#660): a large 4:3 image (the cover photo of #638; without one, the
 * marking on a neutral background), "Save" in its corner for signed-in visitors, the name on one line, the
 * area, and one line of facts: "Effort 2/4 · 8.9 km · ~2.5–3 h". Every missing value says
 * "unknown"; nothing is shown as 0 and no rating is made up.
 */
export function LandingTrailCard({ trail }: { trail: TrailSummary }) {
  const t = useTranslations('landing');
  const format = useFormatter();
  const locale = useLocale() as MarkingLocale;
  const unknown = t('card.unknown');
  const marking = trail.marking ?? null;
  const cover = trail.cover ?? null;
  const half = (value: number) =>
    format.number(value, { minimumFractionDigits: 0, maximumFractionDigits: 1 });

  const length =
    trail.length_m === null
      ? t('card.lengthUnknown')
      : trail.length_m < 1000
        ? t('card.lengthM', { value: format.number(Math.round(trail.length_m)) })
        : t('card.lengthKm', {
            value: format.number(trail.length_m / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          });

  let duration = t('card.durationUnknown');
  if (trail.duration_s !== null) {
    const { from, to } = durationRange(trail.duration_s);
    duration =
      from === to
        ? t('card.durationOne', { value: half(from) })
        : t('card.durationRange', { from: half(from), to: half(to) });
  }

  const effort =
    trail.effort !== null && trail.effort >= 1 && trail.effort <= 4
      ? t('card.effortShort', { level: trail.effort })
      : t('card.effortUnknown');

  const markingText = marking && marking.shape !== 'unknown' ? markingLabel(marking, locale) : unknown;
  const title =
    trail.name.trim() ||
    (trail.from_name && trail.to_name ? `${trail.from_name} → ${trail.to_name}` : t('card.untitled'));

  return (
    <li className="relative w-[min(78vw,300px)] shrink-0 snap-start md:w-[calc((100%-3rem)/3)] lg:w-[calc((100%-4.5rem)/4)]">
      <Link
        href={`/trails/${encodeURIComponent(trail.slug)}`}
        className="group flex h-full flex-col gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        <span className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[repeating-linear-gradient(135deg,#EEF1EC_0_14px,#E4E9E2_14px_28px)]">
          {cover ? (
            <Image
              src={cover.urls.medium_1024}
              alt={cover.alt_text ?? ''}
              width={1024}
              height={768}
              sizes="(min-width: 1024px) 300px, (min-width: 768px) 33vw, 78vw"
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
            />
          ) : marking ? (
            <MarkingBadge
              marking={marking}
              label={markingText}
              size="lg"
              showLabel={false}
              className="rounded-md bg-white p-2 shadow-[0_1px_0_rgba(23,37,30,0.15)] transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
            />
          ) : null}
          <span className="sr-only">{t('card.markingValue', { value: markingText })}</span>
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-lg leading-snug font-semibold group-hover:underline">
            {title}
          </span>
          <span className="truncate text-sm text-text-muted">
            {areaOf(trail) ?? `${t('card.area')}: ${unknown}`}
          </span>
          <span className="truncate text-sm">
            {effort} · {length} · {duration}
          </span>
        </span>
      </Link>
      <CardSaveButton trailId={trail.id} name={title} />
    </li>
  );
}
