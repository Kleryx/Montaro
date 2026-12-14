'use client';

import { useFormatter, useTranslations } from 'next-intl';

import type { TrailSummary } from '@/features/explore/api';
import { useTrailTitle } from '@/features/explore/TrailCard';
import { TrailMapCover } from '@/features/trail-card/TrailMapCover';

/**
 * A trail to pick for the comparison: photo (or its map), name, length, ascent, duration and
 * difficulty. A missing figure says "unknown", never 0. One click adds the trail.
 */
export function TrailPickCard({
  trail,
  added,
  disabled,
  onPick,
}: {
  trail: TrailSummary;
  added: boolean;
  disabled: boolean;
  onPick: (trail: TrailSummary) => void;
}) {
  const t = useTranslations('trail-compare');
  const te = useTranslations('explore');
  const format = useFormatter();
  const title = useTrailTitle()(trail);
  const cover = trail.cover ?? null;
  const unknown = t('unknown');

  const length =
    trail.length_m === null
      ? unknown
      : trail.length_m < 1000
        ? te('card.lengthM', { value: format.number(Math.round(trail.length_m)) })
        : te('card.lengthKm', {
            value: format.number(trail.length_m / 1000, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          });
  const ascent =
    trail.ascent_m === null
      ? unknown
      : te('card.ascentValue', { value: format.number(Math.round(trail.ascent_m)) });
  let duration = unknown;
  if (trail.duration_s !== null) {
    const minutes = Math.max(1, Math.round(trail.duration_s / 60));
    const hours = Math.floor(minutes / 60);
    duration =
      hours > 0 && minutes % 60 === 0
        ? te('card.durationHours', { hours })
        : te('card.durationValue', { hours, minutes: minutes % 60 });
  }
  const difficulty =
    trail.effort !== null && trail.effort >= 1 && trail.effort <= 4
      ? te(`card.effortValue.${trail.effort}` as 'card.effortValue.1')
      : unknown;
  const area = trail.areas.find((item) => item.name)?.name ?? null;

  const facts = [
    { key: 'length', label: t('pick.length'), value: length },
    { key: 'ascent', label: t('pick.ascent'), value: ascent },
    { key: 'duration', label: t('pick.duration'), value: duration },
    { key: 'difficulty', label: t('pick.difficulty'), value: difficulty },
  ];

  return (
    <li className="list-none">
      <button
        type="button"
        onClick={() => onPick(trail)}
        disabled={added || disabled}
        aria-label={t(added ? 'search.addedAria' : 'search.addAria', { name: title })}
        className="mt-ease flex h-full w-full flex-col overflow-hidden rounded-md border border-border bg-surface text-left text-text hover:border-border-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="flex h-28 w-full items-center justify-center overflow-hidden bg-surface-muted">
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
        </span>
        <span className="flex flex-1 flex-col gap-2 p-3">
          <span className="line-clamp-2 text-base leading-snug font-bold">{title}</span>
          {area ? <span className="truncate text-sm text-text-muted">{area}</span> : null}
          <span className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            {facts.map((fact) => (
              <span key={fact.key} className="flex flex-col">
                <span className="text-text-muted">{fact.label}</span>
                <span className="font-medium tabular-nums">{fact.value}</span>
              </span>
            ))}
          </span>
          <span className="mt-auto pt-1 text-sm font-medium">
            {added ? `✓ ${t('search.added')}` : `+ ${t('search.add')}`}
          </span>
        </span>
      </button>
    </li>
  );
}
