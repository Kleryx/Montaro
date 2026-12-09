'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge, UnknownValue } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { formatLength } from '@/features/search/hit';

import { useTrailTitle } from '../explore/TrailCard';

import type { PlaceTrail } from './schemas';

/**
 * A trail that passes near the place (#604, C3): the marking plate, the title and how far it is,
 * and the length large on the right.
 */
export function TrailCard({ item }: { item: PlaceTrail }) {
  const t = useTranslations('places');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const trailTitle = useTrailTitle();
  const number = (value: number, options: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const { trail } = item;
  const marking = trail.marking ?? null;

  return (
    <Link
      href={`/trails/${encodeURIComponent(trail.slug)}`}
      className="flex min-h-11 items-start gap-3 rounded-md border border-border bg-surface p-3 text-text hover:bg-surface-muted"
    >
      <MarkingBadge
        size="lg"
        marking={marking}
        label={markingLabel(marking, locale)}
        showLabel={false}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="line-clamp-2 leading-snug font-bold">{trailTitle(trail)}</span>
        <span className="truncate text-sm text-text-muted">{markingLabel(marking, locale)}</span>
        <span className="text-sm text-text-muted">
          {t('trails.away', { distance: formatLength(item.distance_from_trail_m, number) })}
        </span>
      </span>
      {trail.length_m === null ? (
        <span className="shrink-0 text-sm text-text-muted">
          <UnknownValue label={t('trails.unknownLength')} />
        </span>
      ) : (
        <span className="shrink-0 text-right">
          <span className="sr-only">{t('trails.lengthLabel')}: </span>
          <span className="text-[22px] leading-none font-bold whitespace-nowrap tabular-nums [font-stretch:75%]">
            {formatLength(trail.length_m, number)}
          </span>
        </span>
      )}
    </Link>
  );
}
