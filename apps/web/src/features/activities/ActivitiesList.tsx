'use client';

import { Button, Callout, Skeleton, StatTile } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  ACTIVITY_TYPES,
  type ActivityFilters,
  type ActivitySummary,
  type ActivityType,
  activitiesKey,
  fetchActivities,
} from './api';
import { joined, useDistance, useDuration, useElevation } from './format';
import { ImportButton } from './ImportButton';

export const PAGE_SIZE = 20;
const YEARS_BACK = 10;
const SELECT_CLASS =
  'min-h-11 rounded-md border border-border-strong bg-surface px-3 text-text focus-visible:outline-2 focus-visible:outline-offset-2';

type Field = 'distance_m' | 'moving_time_s' | 'ascent_m';

/** The sum of the known values, and whether any activity lacked the value. */
function total(items: ActivitySummary[], field: Field): { sum: number | null; partial: boolean } {
  let sum: number | null = null;
  let partial = false;
  for (const item of items) {
    const value = item[field];
    if (value === null) partial = true;
    else sum = (sum ?? 0) + value;
  }
  return { sum, partial };
}

function Totals({ items, truncated }: { items: ActivitySummary[]; truncated: boolean }) {
  const t = useTranslations('activities');
  const distance = useDistance();
  const duration = useDuration();
  const elevation = useElevation();
  const totals = useMemo(
    () => ({
      distance: total(items, 'distance_m'),
      moving: total(items, 'moving_time_s'),
      ascent: total(items, 'ascent_m'),
    }),
    [items],
  );
  const unknown = t('unknown');
  const partial = totals.distance.partial || totals.moving.partial || totals.ascent.partial;
  const d = totals.distance.sum === null ? null : distance(totals.distance.sum);
  const a = totals.ascent.sum === null ? null : elevation(totals.ascent.sum);

  return (
    <section aria-labelledby="activities-totals" className="flex flex-col gap-2">
      <h2 id="activities-totals" className="text-lg font-semibold">
        {t('totals.title')}
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="activities-totals">
        <StatTile label={t('totals.count')} value={items.length} unknownLabel={unknown} />
        <StatTile
          label={t('totals.distance')}
          value={d?.value ?? null}
          unit={d?.unit}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('totals.movingTime')}
          value={totals.moving.sum === null ? null : duration(totals.moving.sum)}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('totals.ascent')}
          value={a?.value ?? null}
          unit={a?.unit}
          unknownLabel={unknown}
        />
      </div>
      {partial ? <p className="text-sm text-text-muted">{t('totals.partial')}</p> : null}
      {truncated ? <p className="text-sm text-text-muted">{t('totals.truncated')}</p> : null}
    </section>
  );
}

function ActivityRow({ activity }: { activity: ActivitySummary }) {
  const t = useTranslations('activities');
  const format = useFormatter();
  const distance = useDistance();
  const duration = useDuration();
  const elevation = useElevation();
  const unknown = t('unknown');
  return (
    <li className="rounded-lg border border-border p-3">
      <Link href={`/activities/${activity.id}`} className="text-lg font-semibold underline">
        {activity.name}
      </Link>
      <p className="text-sm text-text-muted">
        {t(`types.${activity.type}`)} ·{' '}
        {format.dateTime(new Date(activity.started_at), { dateStyle: 'medium' })} ·{' '}
        {t(`visibility.${activity.visibility}.label`)}
      </p>
      <p className="text-sm tabular-nums">
        {t('row.stats', {
          distance: activity.distance_m === null ? unknown : joined(distance(activity.distance_m)),
          time: activity.moving_time_s === null ? unknown : duration(activity.moving_time_s),
          ascent: activity.ascent_m === null ? unknown : joined(elevation(activity.ascent_m)),
        })}
      </p>
    </li>
  );
}

/** `/activities`: the signed-in user's own activities, with filters, totals and import. */
export function ActivitiesList() {
  const t = useTranslations('activities');
  const router = useRouter();
  const yearId = useId();
  const typeId = useId();
  const [filters, setFilters] = useState<ActivityFilters>({ year: null, type: null });
  const [shown, setShown] = useState(PAGE_SIZE);

  const query = useQuery({
    queryKey: activitiesKey(filters),
    queryFn: ({ signal }) => fetchActivities(filters, signal),
  });
  const anonymous = query.error instanceof ApiError && query.error.status === 401;

  useEffect(() => {
    if (anonymous) router.replace('/login?next=/activities');
  }, [anonymous, router]);

  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: YEARS_BACK }, (_, i) => thisYear - i);

  const change = (next: ActivityFilters) => {
    setFilters(next);
    setShown(PAGE_SIZE);
  };

  let body;
  if (anonymous) {
    body = <p>{t('list.redirecting')}</p>;
  } else if (query.isPending) {
    body = <Skeleton className="h-40" label={t('list.loading')} />;
  } else if (query.isError) {
    body = (
      <Callout variant="critical" title={t('list.loadFailed')}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('list.retry')}
        </Button>
      </Callout>
    );
  } else {
    const { items, truncated } = query.data;
    body = (
      <>
        <Totals items={items} truncated={truncated} />
        {items.length === 0 ? (
          <p>{t('list.empty')}</p>
        ) : (
          <section aria-labelledby="activities-list" className="flex flex-col gap-3">
            <h2 id="activities-list" className="text-lg font-semibold">
              {t('list.title')}
            </h2>
            <ul className="flex flex-col gap-2" data-testid="activities-list">
              {items.slice(0, shown).map((activity) => (
                <ActivityRow key={activity.id} activity={activity} />
              ))}
            </ul>
            <p className="text-sm text-text-muted" aria-live="polite">
              {t('list.showing', { shown: Math.min(shown, items.length), total: items.length })}
            </p>
            {shown < items.length ? (
              <Button
                variant="secondary"
                className="self-start"
                onClick={() => setShown((n) => n + PAGE_SIZE)}
              >
                {t('list.more')}
              </Button>
            ) : null}
          </section>
        )}
      </>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 md:p-6">
      <h1 className="text-2xl font-semibold">{t('list.heading')}</h1>
      <p className="text-text-muted">{t('list.privateNote')}</p>
      {anonymous ? null : <ImportButton />}
      <div className="flex flex-wrap gap-4" role="group" aria-label={t('filters.label')}>
        <div className="flex flex-col gap-1">
          <label htmlFor={yearId} className="text-sm font-medium">
            {t('filters.year')}
          </label>
          <select
            id={yearId}
            className={SELECT_CLASS}
            value={filters.year ?? ''}
            onChange={(event) =>
              change({ ...filters, year: event.target.value ? Number(event.target.value) : null })
            }
          >
            <option value="">{t('filters.allYears')}</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={typeId} className="text-sm font-medium">
            {t('filters.type')}
          </label>
          <select
            id={typeId}
            className={SELECT_CLASS}
            value={filters.type ?? ''}
            onChange={(event) =>
              change({ ...filters, type: (event.target.value || null) as ActivityType | null })
            }
          >
            <option value="">{t('filters.allTypes')}</option>
            {ACTIVITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`types.${type}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div aria-live="polite" className="flex flex-col gap-6">
        {body}
      </div>
    </div>
  );
}
