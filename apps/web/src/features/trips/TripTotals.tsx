'use client';

import { UnknownValue } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import type { TripStats } from './api';
import { useFormatDistance, useFormatDuration, useFormatElevation } from './format';

/** Distance, ascent, descent and time; a missing value is "unknown", never 0. */
export function StatsList({ stats, compact = false }: { stats: TripStats; compact?: boolean }) {
  const t = useTranslations('trips');
  const distance = useFormatDistance();
  const elevation = useFormatElevation();
  const duration = useFormatDuration();
  const unknown = <UnknownValue label={t('totals.unknown')} />;
  const rows = [
    { key: 'length', value: stats.length_m, show: distance },
    { key: 'ascent', value: stats.ascent_m, show: elevation },
    ...(compact
      ? []
      : [
          { key: 'descent', value: stats.descent_m, show: elevation },
          { key: 'duration', value: stats.duration_s, show: duration },
        ]),
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
      {rows.map((row) => (
        <div key={row.key}>
          <dt className="text-text-muted">{t(`totals.${row.key}`)}</dt>
          <dd className="font-medium">{row.value === null ? unknown : row.show(row.value)}</dd>
        </div>
      ))}
    </dl>
  );
}
