'use client';

import {
  Button,
  buttonVariants,
  Callout,
  EmptyState,
  Select,
  Skeleton,
  StatTile,
} from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import {
  activitiesKey,
  ACTIVITY_TYPES,
  type ActivitySummary,
  type ActivityType,
  fetchActivities,
} from '@/features/activities/api';
import { joined, useDistance, useDuration, useElevation } from '@/features/activities/format';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  type Bucket,
  type DashboardFilters,
  PERIODS,
  type Period,
  type Stats,
  fetchStats,
  fetchTracks,
  interval,
  statsKey,
  tracksKey,
} from './api';
import { type Bar, BarChart } from './BarChart';
import { Highlights, TypeBreakdown } from './Breakdown';
import { type Measure, MEASURES, unknownBuckets, within } from './measures';
import { TracksMap } from './TracksMap';

const YEARS_BACK = 10;

function dayOf(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function useBucketLabel(period: Period): (bucket: Bucket) => string {
  const format = useFormatter();
  return (bucket) => {
    const day = dayOf(bucket.start);
    if (period === 'year') return String(day.getFullYear());
    if (period === 'month') return format.dateTime(day, { month: 'short' });
    return format.dateTime(day, { day: 'numeric', month: 'short' });
  };
}

/** Nothing known about the missing values yet, or not all activities could be read. */
const NO_ITEMS: ActivitySummary[] = [];

/** The sum of a measure, or `null` when there are activities but none has it. */
function known(stats: Stats, items: ActivitySummary[], measure: Measure): number | null {
  const unknown = items.length > 0 && items.every((item) => item[measure] === null);
  return unknown ? null : stats.totals[measure];
}

function Totals({
  stats,
  items,
  title,
}: {
  stats: Stats;
  items: ActivitySummary[];
  title: string;
}) {
  const t = useTranslations('activity-dashboard');
  const toDistance = useDistance();
  const toElevation = useElevation();
  const toDuration = useDuration();
  const unknown = t('unknown');
  const meters = known(stats, items, 'distance_m');
  const climbed = known(stats, items, 'ascent_m');
  const seconds = known(stats, items, 'moving_time_s');
  const distance = meters === null ? null : toDistance(meters);
  const ascent = climbed === null ? null : toElevation(climbed);
  const partial = items.some((item) => MEASURES.some((measure) => item[measure] === null));
  return (
    <section aria-labelledby="dashboard-totals" className="flex flex-col gap-2">
      <h3 id="dashboard-totals" className="text-lg font-semibold">
        {title}
      </h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label={t('totals.count')} value={stats.totals.count} unknownLabel={unknown} />
        <StatTile
          label={t('totals.distance')}
          value={distance?.value ?? null}
          unit={distance?.unit}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('totals.movingTime')}
          value={seconds === null ? null : toDuration(seconds)}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('totals.ascent')}
          value={ascent?.value ?? null}
          unit={ascent?.unit}
          unknownLabel={unknown}
        />
      </div>
      {partial ? <p className="text-sm text-text-muted">{t('totals.partial')}</p> : null}
    </section>
  );
}

function Charts({ stats, items }: { stats: Stats; items: ActivitySummary[] }) {
  const t = useTranslations('activity-dashboard');
  const tActivities = useTranslations('activities');
  const format = useFormatter();
  const label = useBucketLabel(stats.period);
  const distance = useDistance();
  const elevation = useElevation();
  const duration = useDuration();
  const barsOf = (measure: Measure, text: (value: number) => string): Bar[] => {
    const unknown = unknownBuckets(items, stats.buckets, measure);
    return stats.buckets.map((bucket) => {
      const value = unknown.has(bucket.start) ? null : bucket[measure];
      return {
        key: bucket.start,
        label: label(bucket),
        value,
        text: value === null ? t('unknown') : text(value),
      };
    });
  };
  const counts: Bar[] = stats.buckets.map((bucket) => ({
    key: bucket.start,
    label: label(bucket),
    value: bucket.count,
    text: format.number(bucket.count),
  }));
  return (
    <section aria-label={t('chart.title')} className="grid gap-4 md:grid-cols-2">
      <BarChart title={t('chart.count')} bars={counts} axis={{ size: 1, unit: '' }} />
      <BarChart
        title={t('chart.distance')}
        bars={barsOf('distance_m', (value) => joined(distance(value)))}
        axis={{ size: 1000, unit: tActivities('units.km') }}
      />
      <BarChart
        title={t('chart.movingTime')}
        bars={barsOf('moving_time_s', duration)}
        axis={{ size: 3600, unit: t('chart.hours') }}
      />
      <BarChart
        title={t('chart.ascent')}
        bars={barsOf('ascent_m', (value) => joined(elevation(value)))}
        axis={{ size: 1, unit: tActivities('units.m') }}
      />
    </section>
  );
}

function TracksSection({ filters }: { filters: DashboardFilters }) {
  const t = useTranslations('activity-dashboard');
  const query = useQuery({
    queryKey: tracksKey(filters),
    queryFn: ({ signal }) => fetchTracks(filters, signal),
  });
  if (query.isPending) return <Skeleton className="h-96" label={t('map.loading')} />;
  if (query.isError)
    return (
      <Callout variant="critical" title={t('map.loadFailed')}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  if (query.data.features.length === 0) return null;
  return <TracksMap tracks={query.data} />;
}

/** The logged-in user's own statistics: totals per period, charts and the map of their tracks. */
export function Dashboard() {
  const t = useTranslations('activity-dashboard');
  const tActivities = useTranslations('activities');
  const router = useRouter();
  const thisYear = new Date().getFullYear();
  const [filters, setFilters] = useState<DashboardFilters>({
    period: 'month',
    year: thisYear,
    type: null,
  });
  const years = useMemo(
    () => Array.from({ length: YEARS_BACK }, (_, i) => thisYear - i),
    [thisYear],
  );

  const query = useQuery({
    queryKey: statsKey(filters),
    queryFn: ({ signal }) => fetchStats(filters, signal),
  });
  // The activities themselves: the split by type, the longest ones and which values are missing.
  const listFilters = {
    year: filters.period === 'year' ? null : filters.year,
    type: filters.type,
  };
  const list = useQuery({
    queryKey: activitiesKey(listFilters),
    queryFn: ({ signal }) => fetchActivities(listFilters, signal),
  });
  const items = useMemo(() => {
    if (!list.data || list.data.truncated) return NO_ITEMS;
    const { from, to } = interval(filters);
    return within(list.data.items, from, to);
  }, [list.data, filters]);
  const anonymous = query.error instanceof ApiError && query.error.status === 401;
  useEffect(() => {
    if (anonymous) router.replace('/login?next=/activities');
  }, [anonymous, router]);

  let body;
  if (anonymous) {
    body = <p>{t('redirecting')}</p>;
  } else if (query.isPending) {
    body = <Skeleton className="h-64" label={t('loading')} />;
  } else if (query.isError) {
    body = (
      <Callout variant="critical" title={t('loadFailed')}>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  } else {
    const stats = query.data;
    const title =
      filters.period === 'year'
        ? t('totals.years', { from: filters.year - 4, to: filters.year })
        : t('totals.year', { year: filters.year });
    const none = stats.totals.count === 0;
    body = (
      <>
        {none ? (
          <EmptyState
            title={t('empty')}
            description={t('emptyHint')}
            headingLevel={3}
            illustration="/illustrations/activities.svg"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {filters.period === 'year' ? null : (
                  <Button
                    variant="secondary"
                    onClick={() => setFilters({ ...filters, period: 'year' })}
                  >
                    {t('showYears')}
                  </Button>
                )}
                <Link
                  href="/activities?tab=journal"
                  className={buttonVariants({ variant: 'primary' })}
                >
                  {t('addActivity')}
                </Link>
              </div>
            }
          />
        ) : null}
        <Totals stats={stats} items={items} title={title} />
        <Charts stats={stats} items={items} />
        {none ? null : list.isPending ? (
          <Skeleton className="h-48" label={t('loading')} />
        ) : list.isError ? (
          <Callout variant="critical" title={t('detailsFailed')}>
            <Button variant="secondary" onClick={() => void list.refetch()}>
              {t('retry')}
            </Button>
          </Callout>
        ) : list.data.truncated ? (
          <p className="text-sm text-text-muted">{t('detailsTruncated')}</p>
        ) : (
          <div className="grid items-start gap-4 md:grid-cols-2">
            {filters.type === null ? <TypeBreakdown items={items} /> : null}
            <Highlights items={items} />
          </div>
        )}
        {none ? null : <TracksSection filters={filters} />}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-2xl font-bold">{t('title')}</h2>
      <p className="text-sm text-text-muted">{t('private')}</p>
      <form className="flex flex-wrap gap-3" onSubmit={(e) => e.preventDefault()}>
        <Select
          label={t('filters.period')}
          value={filters.period}
          onValueChange={(value) => setFilters({ ...filters, period: value as Period })}
          options={PERIODS.map((p) => ({ value: p, label: t(`periods.${p}`) }))}
        />
        <Select
          label={t('filters.year')}
          value={String(filters.year)}
          onValueChange={(value) => setFilters({ ...filters, year: Number(value) })}
          options={years.map((y) => ({ value: String(y), label: String(y) }))}
        />
        <Select
          label={t('filters.type')}
          value={filters.type ?? ''}
          onValueChange={(value) =>
            setFilters({ ...filters, type: (value || null) as ActivityType | null })
          }
          options={[
            { value: '', label: t('filters.allTypes') },
            ...ACTIVITY_TYPES.map((type) => ({ value: type, label: tActivities(`types.${type}`) })),
          ]}
        />
      </form>
      <div aria-live="polite" className="flex flex-col gap-6">
        {body}
      </div>
    </div>
  );
}
