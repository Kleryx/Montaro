'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import Image from 'next/image';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CSSProperties } from 'react';

import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
import { Link } from '@/i18n/navigation';

import type { TrailSummary } from '../explore/api';
import { useTrailTitle } from '../explore/TrailCard';

import './ai-search.css';

/**
 * One result of the AI search: the cover photo of the trail (#638) or, without one, the map of the
 * trail (#750), never a generic image. Only known figures are shown; every missing one is listed
 * once as "unknown", never as 0.
 */
export function AiTrailCard({ trail, style }: { trail: TrailSummary; style?: CSSProperties }) {
  const t = useTranslations('explore');
  const format = useFormatter();
  const locale = useLocale() as MarkingLocale;
  const trailTitle = useTrailTitle();
  const title = trailTitle(trail);
  const cover = trail.cover ?? null;
  const areaName = trail.areas.find((area) => area.name)?.name ?? null;
  const subtitle = [markingLabel(trail.marking ?? null, locale), areaName]
    .filter(Boolean)
    .join(' · ');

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
      ? t(`card.effortValue.${trail.effort}` as 'card.effortValue.1')
      : null;

  const facts = [
    { key: 'length', label: t('card.length'), value: length },
    { key: 'ascent', label: t('card.ascent'), value: ascent },
    { key: 'duration', label: t('card.duration'), value: duration },
    { key: 'effort', label: t('card.effort'), value: effort },
  ];
  const known = facts.filter((fact) => fact.value !== null);
  const missing = facts.filter((fact) => fact.value === null).map((fact) => fact.key);
  const missingText = missing.length
    ? t('card.unknownGroup', {
        fields: format.list(missing.map((key) => t(`card.fields.${key}` as 'card.fields.length'))),
      })
    : null;

  return (
    <li style={style} data-trail-id={trail.id} className="mt-ai-card list-none">
      <article className="mt-ai-glass mt-glow-in group relative flex h-full flex-col overflow-hidden rounded-2xl text-text">
        <div className="relative aspect-[16/10] overflow-hidden bg-surface-muted">
          {cover ? (
            <Image
              src={cover.urls.medium_1024}
              alt={cover.alt_text ?? ''}
              width={1024}
              height={640}
              sizes="(min-width: 1024px) 320px, (min-width: 640px) 45vw, 92vw"
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
            />
          ) : (
            <TrailMapCover
              slug={trail.slug}
              name={title}
              size="medium"
              className="transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
            />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
          <h3 className="line-clamp-2 text-base leading-snug font-bold">
            <Link
              href={`/trails/${encodeURIComponent(trail.slug)}`}
              className="after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {title}
            </Link>
          </h3>
          {subtitle ? <p className="truncate text-sm text-text-muted">{subtitle}</p> : null}
          {known.length ? (
            <dl className="m-0 flex flex-wrap gap-x-3 gap-y-0.5 text-sm font-medium tabular-nums">
              {known.map((fact) => (
                <div key={fact.key} className="inline-flex gap-1">
                  <dt className="sr-only">{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {missingText ? <p className="text-sm text-text-muted">{missingText}</p> : null}
        </div>
      </article>
    </li>
  );
}

/** The trail cards of an answer, in a responsive grid. */
export function AiTrailList({
  items,
  label,
}: {
  items: TrailSummary[];
  label?: string;
}) {
  const t = useTranslations('ai-search');
  return (
    <ul aria-label={label ?? t('results.list')} className="mt-ai-results m-0 grid gap-3 p-0">
      {items.map((trail, index) => (
        <AiTrailCard
          key={trail.id}
          trail={trail}
          style={{ '--mt-ai-delay': `${Math.min(index, 8) * 90}ms` } as CSSProperties}
        />
      ))}
    </ul>
  );
}
