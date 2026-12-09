'use client';

import { type Marking, markingLabel, type MarkingLocale } from '@montaro/geo';
import { Badge, MarkingBadge } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

import { Link } from '@/i18n/navigation';

import { CompareToggle } from '../trail-compare/CompareToggle';

import type { TrailSummary } from './api';

/** Height of a card in px; the list uses it to render only the cards that are on screen. */
export const CARD_HEIGHT = 180;

type TitleSource = Pick<TrailSummary, 'name'> &
  Partial<Pick<TrailSummary, 'from_name' | 'to_name'>> & { marking?: Marking | null };

/**
 * The card title: the trail's name; without one, "From → To" from OSM; without those either,
 * "Trail with <marking>". Nothing is made up.
 */
export function useTrailTitle(): (trail: TitleSource) => string {
  const t = useTranslations('explore');
  const locale = useLocale() as MarkingLocale;
  return (trail) => {
    const name = trail.name.trim();
    if (name) return name;
    const from = trail.from_name?.trim();
    const to = trail.to_name?.trim();
    if (from && to) return t('card.fromTo', { from, to });
    const marking = trail.marking ?? null;
    if (marking) return t('card.untitled', { marking: markingLabel(marking, locale) });
    return t('card.untitledNoMarking');
  };
}

export interface TrailCardProps {
  trail: TrailSummary;
  highlighted?: boolean;
  onHighlight?: (id: string | null) => void;
  style?: CSSProperties;
  position?: { index: number; size: number };
  /** Kept for callers on the map sheet; since #604 the card looks the same everywhere. */
  glass?: boolean;
  /** Offers the "Compare" option (explore only). */
  compare?: boolean;
}

/**
 * One trail of the list (#604, C3): the marking plate, the title and the area, the length large on
 * the right, the known figures on one line and every missing one grouped on a single
 * "…: unknown" line. Missing values are never shown as 0.
 */
export function TrailCard({
  trail,
  highlighted,
  onHighlight,
  style,
  position,
  compare = false,
}: TrailCardProps) {
  const t = useTranslations('explore');
  const tf = useTranslations('explore-filters');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const marking = trail.marking ?? null;
  const trailTitle = useTrailTitle();
  const title = trailTitle(trail);

  const length =
    trail.length_m === null
      ? null
      : Math.round(trail.length_m) < 1000
        ? t('card.lengthM', { value: format.number(Math.round(trail.length_m)) })
        : t('card.lengthKm', {
            value: format.number(trail.length_m / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          });
  const ascent =
    trail.ascent_m === null
      ? null
      : t('card.ascentValue', { value: format.number(Math.round(trail.ascent_m)) });

  let duration: string | null = null;
  if (trail.duration_s !== null) {
    const minutes = Math.max(1, Math.round(trail.duration_s / 60));
    const hours = Math.floor(minutes / 60);
    duration =
      hours > 0 && minutes % 60 === 0
        ? t('card.durationHours', { hours })
        : t('card.durationValue', { hours, minutes: minutes % 60 });
  }

  const effort =
    trail.effort !== null && trail.effort >= 1 && trail.effort <= 4
      ? t('card.effortShort', {
          value: t(`card.effortValue.${trail.effort}` as 'card.effortValue.1'),
        })
      : null;
  const areaName = trail.areas.find((area) => area.name)?.name ?? null;
  // Only the three non-allowed values get a badge; a missing field is not shown as "unknown".
  const dogPolicy = trail.dog_policy && trail.dog_policy !== 'allowed' ? trail.dog_policy : null;

  const known = [
    ascent ? { key: 'ascent', label: t('card.ascent'), value: `↑ ${ascent}` } : null,
    duration ? { key: 'duration', label: t('card.duration'), value: duration } : null,
    effort ? { key: 'effort', label: t('card.effort'), value: effort } : null,
  ].filter((item) => item !== null);
  const missing = (
    [
      length === null ? 'length' : null,
      ascent === null ? 'ascent' : null,
      duration === null ? 'duration' : null,
      effort === null ? 'effort' : null,
      areaName === null ? 'area' : null,
    ] as const
  ).filter((key) => key !== null);
  const missingText = missing.length
    ? capitalize(
        t('card.unknownGroup', {
          fields: format.list(missing.map((key) => t(`card.fields.${key}`))),
        }),
      )
    : null;
  const subtitle = [markingLabel(marking, locale), areaName].filter(Boolean).join(' · ');

  return (
    <li
      style={{ ...style, height: CARD_HEIGHT }}
      aria-posinset={position ? position.index + 1 : undefined}
      aria-setsize={position?.size}
      data-trail-id={trail.id}
      data-highlighted={highlighted ? 'true' : undefined}
      onMouseEnter={() => onHighlight?.(trail.id)}
      onMouseLeave={() => onHighlight?.(null)}
      onFocus={() => onHighlight?.(trail.id)}
      onBlur={() => onHighlight?.(null)}
      className="list-none"
    >
      <article
        className={`relative flex h-full flex-col gap-2 overflow-hidden rounded-md border bg-surface p-3 text-text ${
          highlighted ? 'border-brand ring-2 ring-brand' : 'border-border'
        }`}
      >
        <div className="flex items-start gap-3">
          <TrailThumb trail={trail} />
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 text-base leading-snug font-bold">
              <Link
                href={`/trails/${encodeURIComponent(trail.slug)}`}
                className="after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {title}
              </Link>
            </h3>
            <p className="truncate text-sm text-text-muted">{subtitle}</p>
          </div>
          {length ? (
            <p className="shrink-0 text-right">
              <span className="sr-only">{t('card.length')}: </span>
              <span className="text-[22px] leading-none font-bold whitespace-nowrap tabular-nums [font-stretch:75%]">
                {length}
              </span>
            </p>
          ) : null}
        </div>
        {known.length || dogPolicy ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {known.length ? (
              <dl className="flex flex-wrap gap-x-3 font-medium tabular-nums">
                {known.map((item) => (
                  <div key={item.key}>
                    <dt className="sr-only">{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {dogPolicy ? <Badge className="shrink-0">{tf(`dogBadge.${dogPolicy}`)}</Badge> : null}
          </div>
        ) : null}
        <div className="mt-auto flex min-w-0 items-center justify-between gap-2">
          <p className="line-clamp-2 text-sm text-text-muted">{missingText}</p>
          {compare ? <CompareToggle slug={trail.slug} name={title} /> : null}
        </div>
      </article>
    </li>
  );
}

/**
 * The cover photo (#638) in a small square; without one, the marking on a neutral background,
 * never a generic mountain photo.
 */
function TrailThumb({ trail }: { trail: TrailSummary }) {
  const locale = useLocale() as MarkingLocale;
  const marking = trail.marking ?? null;
  const cover = trail.cover ?? null;
  return (
    <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-muted">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage
        <img
          src={cover.urls.thumb_400}
          alt={cover.alt_text ?? ''}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <MarkingBadge
          size="lg"
          marking={marking}
          label={markingLabel(marking, locale)}
          showLabel={false}
        />
      )}
    </div>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}
