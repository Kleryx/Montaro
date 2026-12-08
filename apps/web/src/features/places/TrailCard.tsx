'use client';

import { markingLabel, type MarkingLocale } from '@montaro/geo';
import { MarkingBadge, UnknownValue } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { formatLength } from '@/features/search/hit';

import type { PlaceTrail } from './schemas';

/** A trail that passes near the place: name, marking (symbol and text), length and distance. */
export function TrailCard({ item }: { item: PlaceTrail }) {
  const t = useTranslations('places');
  const locale = useLocale() as MarkingLocale;
  const format = useFormatter();
  const number = (value: number, options: Intl.NumberFormatOptions) =>
    format.number(value, options);
  const { trail } = item;
  const marking = trail.marking ?? null;

  return (
    <Link
      href={`/trails/${encodeURIComponent(trail.slug)}`}
      className="flex min-h-11 flex-col gap-1 rounded-lg border border-border bg-surface p-4 text-text hover:bg-surface-muted"
    >
      <span className="font-medium">{trail.name}</span>
      <span className="flex flex-wrap items-center gap-x-2 text-sm text-text-muted">
        <MarkingBadge size="sm" marking={marking} label={markingLabel(marking, locale)} />
        <span aria-hidden="true">·</span>
        {trail.length_m === null ? (
          <UnknownValue label={t('trails.unknownLength')} />
        ) : (
          <span>{formatLength(trail.length_m, number)}</span>
        )}
      </span>
      <span className="text-sm text-text-muted">
        {t('trails.away', { distance: formatLength(item.distance_from_trail_m, number) })}
      </span>
    </Link>
  );
}
