'use client';

import { useFormatter, useTranslations } from 'next-intl';

import type { TrailSummary } from '@/features/explore/api';
import { useTrailTitle } from '@/features/explore/TrailCard';
import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
import { formatDurationRange } from '@/features/trail-page/format';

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
  const duration = trail.duration_s === null ? unknown : formatDurationRange(trail.duration_s);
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
        className="mt-ease flex w-full items-center gap-3 rounded-md border border-border bg-surface p-2 text-left text-text hover:border-border-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-surface-muted">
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
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm leading-snug font-bold">{title}</span>
          <span className="truncate text-xs text-text-muted tabular-nums">
            {[area, ...facts.slice(0, 3).map((fact) => fact.value)]
              .filter((part) => typeof part === 'string' && part.length > 0)
              .join(' · ')}
          </span>
        </span>
        <span className="shrink-0 text-sm font-medium">
          {added ? `✓ ${t('search.added')}` : `+ ${t('search.add')}`}
        </span>
      </button>
    </li>
  );
}
