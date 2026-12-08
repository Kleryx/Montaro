'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { Badge, MarkingBadge, UnknownValue } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

import { Link } from '@/i18n/navigation';

import { CompareToggle } from '../trail-compare/CompareToggle';

import type { TrailSummary } from './api';

/** Height of a card in px; the list uses it to render only the cards that are on screen. */
export const CARD_HEIGHT = 200;

export interface TrailCardProps {
  trail: TrailSummary;
  highlighted?: boolean;
  onHighlight?: (id: string | null) => void;
  style?: CSSProperties;
  position?: { index: number; size: number };
  /** A tile on a clear-glass sheet over the map, instead of a solid card. */
  glass?: boolean;
  /** Offers the "Compare" option (explore only). */
  compare?: boolean;
}

/** One trail of the list. Missing values are written "unknown", never as 0. */
export function TrailCard({
  trail,
  highlighted,
  onHighlight,
  style,
  position,
  glass = false,
  compare = false,
}: TrailCardProps) {
  const t = useTranslations('explore');
  const tf = useTranslations('explore-filters');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const unknown = <UnknownValue label={t('card.unknown')} />;

  const length =
    trail.length_m === null
      ? unknown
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
      ? unknown
      : t('card.ascentValue', { value: format.number(Math.round(trail.ascent_m)) });

  let duration: React.ReactNode = unknown;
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
      ? t(`card.effortValue.${trail.effort}` as 'card.effortValue.1')
      : unknown;
  const areaName = trail.areas.find((area) => area.name)?.name;
  const marking = trail.marking ?? null;
  // Only the three non-allowed values get a badge; a missing field is not shown as "unknown".
  const dogPolicy = trail.dog_policy && trail.dog_policy !== 'allowed' ? trail.dog_policy : null;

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
        className={
          glass
            ? `mt-glass-tile relative flex h-full flex-col gap-2 overflow-hidden rounded-[18px] p-3 ${
                highlighted ? 'bg-white/10 ring-2 ring-current' : ''
              }`
            : `relative flex h-full flex-col gap-2 overflow-hidden rounded-lg border bg-surface p-3 text-text ${
                highlighted ? 'border-brand ring-2 ring-brand' : 'border-border'
              }`
        }
      >
        <h3 className="truncate text-base font-semibold">
          <Link
            href={`/trails/${encodeURIComponent(trail.slug)}`}
            className={`focus-visible:outline-2 focus-visible:outline-offset-2 after:absolute after:inset-0 ${glass ? 'focus-visible:outline-focus' : 'focus-visible:outline-brand'}`}
          >
            {trail.name}
          </Link>
        </h3>
        <div className="flex min-w-0 items-center gap-2">
          <MarkingBadge
            size="sm"
            marking={marking}
            label={markingLabel(marking, locale)}
            className="min-w-0"
          />
          {dogPolicy ? <Badge className="shrink-0">{tf(`dogBadge.${dogPolicy}`)}</Badge> : null}
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <Stat label={t('card.length')}>{length}</Stat>
          <Stat label={t('card.ascent')}>{ascent}</Stat>
          <Stat label={t('card.duration')}>{duration}</Stat>
          <Stat label={t('card.effort')}>{effort}</Stat>
        </dl>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="truncate text-sm text-text-muted">
            <span className="font-medium">{t('card.area')}: </span>
            {areaName ?? unknown}
          </p>
          {compare ? <CompareToggle slug={trail.slug} name={trail.name} /> : null}
        </div>
      </article>
    </li>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-text-muted">{label}</dt>
      <dd className="truncate font-medium">{children}</dd>
    </div>
  );
}
