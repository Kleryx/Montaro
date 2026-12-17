'use client';

import { UnknownValue } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

import type { ActivitySummary } from '@/features/activities/api';
import { joined, useDistance, useDuration, useElevation } from '@/features/activities/format';
import { ActivityIcon } from '@/features/activity-types/ActivityIcon';
import { Link } from '@/i18n/navigation';

import { byType, largest } from './measures';

/** How many activities of each type, as bars of one colour: the name says which is which. */
export function TypeBreakdown({ items }: { items: ActivitySummary[] }) {
  const t = useTranslations('activity-dashboard');
  const tActivities = useTranslations('activities');
  const format = useFormatter();
  const rows = byType(items);
  const max = rows[0]?.count ?? 0;
  return (
    <section
      aria-labelledby="dashboard-types"
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <h3 id="dashboard-types" className="font-semibold">
        {t('byType.title')}
      </h3>
      <ul className="flex flex-col gap-3">
        {rows.map(({ type, count }) => (
          <li key={type} className="flex flex-col gap-1 text-sm">
            <span className="flex items-center gap-2">
              {type === 'other' ? null : <ActivityIcon type={type} size={18} />}
              <span className="min-w-0 flex-1">{tActivities(`types.${type}`)}</span>
              <span className="font-semibold tabular-nums">{format.number(count)}</span>
            </span>
            <span
              aria-hidden="true"
              className="h-2 rounded-r bg-[var(--mt-mark-green)]"
              style={{ width: `${(count / max) * 100}%` }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The longest and the highest of the user's own outings; nothing is compared with other people. */
export function Highlights({ items }: { items: ActivitySummary[] }) {
  const t = useTranslations('activity-dashboard');
  const format = useFormatter();
  const distance = useDistance();
  const elevation = useElevation();
  const duration = useDuration();
  const meters = (value: number) => joined(elevation(value));
  const rows = [
    { key: 'distance', text: (v: number) => joined(distance(v)), best: largest(items, 'distance_m') },
    { key: 'movingTime', text: duration, best: largest(items, 'moving_time_s') },
    { key: 'ascent', text: meters, best: largest(items, 'ascent_m') },
    { key: 'altitude', text: meters, best: largest(items, 'max_ele_m') },
  ] as const;
  return (
    <section
      aria-labelledby="dashboard-highlights"
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <h3 id="dashboard-highlights" className="font-semibold">
        {t('highlights.title')}
      </h3>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map(({ key, text, best }) => (
          <div key={key} className="min-w-0">
            <dt className="text-sm text-text-muted">{t(`highlights.${key}`)}</dt>
            <dd>
              {best ? (
                <>
                  <span className="text-xl font-semibold tabular-nums">{text(best.value)}</span>
                  <Link
                    href={`/activities/${best.activity.id}`}
                    className="block truncate text-sm underline"
                  >
                    {best.activity.name}
                  </Link>
                  <span className="text-sm text-text-muted">
                    {format.dateTime(new Date(best.activity.started_at), { dateStyle: 'medium' })}
                  </span>
                </>
              ) : (
                <UnknownValue label={t('unknown')} />
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
