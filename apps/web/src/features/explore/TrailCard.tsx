'use client';

import { type Marking, markingLabel, type MarkingLocale } from '@montaro/geo';
import { Badge } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
import { Link } from '@/i18n/navigation';

import { CompareToggle } from '../trail-compare/CompareToggle';

import type { TrailSummary } from './api';

/** Height of a card in px; the list uses it to render only the cards that are on screen. */
export const CARD_HEIGHT = 154;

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
 * One trail of the list (#604, C3; compact since #728): the marking plate, the title and the area,
 * the length on the right, the known figures with small icons, and every missing one grouped on a
 * single "…: unknown" line. Missing values are never shown as 0. The card lifts on hover and
 * fades in when it appears; both are off with `prefers-reduced-motion` (`mt-pop`, `motion-safe`).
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
      ? // Only the level ("ușor", "solicitant"): the coloured dot and the hidden label say it is the effort.
        t(`card.effortValue.${trail.effort}` as 'card.effortValue.1')
      : null;
  const areaName = trail.areas.find((area) => area.name)?.name ?? null;
  // Only a known restriction (forbidden, on a leash) gets a badge; "unknown" is not shown in the list.
  const dogPolicy =
    trail.dog_policy && trail.dog_policy !== 'allowed' && trail.dog_policy !== 'unknown' ? trail.dog_policy : null;

  const known = [
    ascent
      ? { key: 'ascent', label: t('card.ascent'), value: ascent, icon: <AscentIcon /> }
      : null,
    duration
      ? { key: 'duration', label: t('card.duration'), value: duration, icon: <ClockIcon /> }
      : null,
    effort
      ? {
          key: 'effort',
          label: t('card.effort'),
          value: effort,
          icon: <EffortDot level={trail.effort ?? 1} />,
        }
      : null,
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
        style={{
          animationDelay: position ? `${(position.index % 8) * 30}ms` : undefined,
          animationFillMode: 'backwards',
        }}
        className={`mt-pop mt-ease relative flex h-full flex-col justify-start gap-1 overflow-hidden rounded-md border bg-surface p-2.5 text-text hover:bg-surface-muted hover:shadow-raised motion-safe:hover:-translate-y-px ${
          highlighted ? 'border-brand ring-2 ring-brand' : 'border-border hover:border-border-strong'
        }`}
      >
        <div className="flex items-start gap-2.5">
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
          <div className="flex shrink-0 flex-col items-end gap-1">
            {length ? (
              <p className="text-right">
                <span className="sr-only">{t('card.length')}: </span>
                <span className="inline-flex items-center gap-1 text-lg leading-none font-bold whitespace-nowrap tabular-nums">
                  <RouteIcon />
                  {length}
                </span>
              </p>
            ) : null}
            {compare ? <CompareToggle slug={trail.slug} name={title} /> : null}
          </div>
        </div>
        <div className="min-w-0">
          <div className="min-w-0">
            {known.length || dogPolicy ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                {known.length ? (
                  <dl className="flex flex-wrap gap-x-3 font-medium tabular-nums">
                    {known.map((item) => (
                      <div key={item.key} className="inline-flex items-center gap-1">
                        <dt className="sr-only">{item.label}</dt>
                        <span aria-hidden="true" className="inline-flex text-text-muted">
                          {item.icon}
                        </span>
                        <dd>{item.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {dogPolicy ? (
                  <Badge className="shrink-0">{tf(`dogBadge.${dogPolicy}`)}</Badge>
                ) : null}
              </div>
            ) : null}
            {missingText ? (
              <p className="line-clamp-1 text-sm text-text-muted">{missingText}</p>
            ) : null}
          </div>
        </div>
      </article>
    </li>
  );
}

/**
 * The cover photo (#638) in a small square; without one, the map of the trail (#750),
 * never a generic image.
 */
function TrailThumb({ trail }: { trail: TrailSummary }) {
  const cover = trail.cover ?? null;
  return (
    <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-muted">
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
        <TrailMapCover slug={trail.slug} name={trail.name} size="thumb" />
      )}
    </div>
  );
}

const iconProps = {
  viewBox: '0 0 24 24',
  width: 16,
  height: 16,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

export function RouteIcon() {
  return (
    <svg {...iconProps} aria-hidden="true">
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" />
    </svg>
  );
}

export function AscentIcon() {
  return (
    <svg {...iconProps} aria-hidden="true">
      <path d="M3 20l6-11 4 7 3-5 5 9z" />
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg {...iconProps} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

/** The effort as a coloured dot: green, amber, orange, red. The words say the same. */
export function EffortDot({ level }: { level: number }) {
  const color =
    level <= 1
      ? 'bg-accent'
      : level === 2
        ? 'bg-warning'
        : level === 3
          ? 'bg-critical'
          : 'bg-critical-strong';
  return <span className={`inline-block size-3 rounded-full border border-text/30 ${color}`} />;
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}
