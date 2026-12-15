'use client';

import { Button, Callout, Select, Skeleton, StatTile } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import { ACTIVITY_TYPES, type ActivityType } from '@/features/activities/api';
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
  statsKey,
  tracksKey,
} from './api';
import { type Bar, BarChart } from './BarChart';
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

function Totals({ stats, title }: { stats: Stats; title: string }) {
  const t = useTranslations('activity-dashboard');
  const distance = useDistance()(stats.totals.distance_m);
  const ascent = useElevation()(stats.totals.ascent_m);
  const duration = useDuration();
  const unknown = t('unknown');
  return (
    <section aria-labelledby="dashboard-totals" className="flex flex-col gap-2">
      <h2 id="dashboard-totals" className="text-lg font-semibold">
        {title}
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label={t('totals.count')} value={stats.totals.count} unknownLabel={unknown} />
        <StatTile
          label={t('totals.distance')}
          value={distance.value}
          unit={distance.unit}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('totals.movingTime')}
          value={duration(stats.totals.moving_time_s)}
          unknownLabel={unknown}
        />
        <StatTile
          label={t('totals.ascent')}
          value={ascent.value}
          unit={ascent.unit}
          unknownLabel={unknown}
        />
      </div>
      <p className="text-sm text-text-muted">{t('totals.ascentNote')}</p>
    </section>
  );
}

function Charts({ stats }: { stats: Stats }) {
  const t = useTranslations('activity-dashboard');
  const label = useBucketLabel(stats.period);
  const distance = useDistance();
  const elevation = useElevation();
  const distanceBars: Bar[] = stats.buckets.map((b) => ({
    key: b.start,
    label: label(b),
    value: b.distance_m,
    text: joined(distance(b.distance_m)),
  }));
  const ascentBars: Bar[] = stats.buckets.map((b) => ({
    key: b.start,
    label: label(b),
    value: b.ascent_m,
    text: joined(elevation(b.ascent_m)),
  }));
  return (
    <section aria-label={t('chart.title')} className="grid gap-6 md:grid-cols-2">
      <BarChart title={t('chart.distance')} bars={distanceBars} color="var(--mt-text)" />
      <BarChart title={t('chart.ascent')} bars={ascentBars} color="var(--mt-text-muted)" />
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
  const anonymous = query.error instanceof ApiError && query.error.status === 401;
  useEffect(() => {
    if (anonymous) router.replace('/login?next=/activities/dashboard');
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
    body =
      stats.totals.count === 0 ? (
        <p>{t('empty')}</p>
      ) : (
        <>
          <Totals stats={stats} title={title} />
          <Charts stats={stats} />
          <TracksSection filters={filters} />
        </>
      );
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <Link href="/activities" className="underline">
          {t('back')}
        </Link>
      </div>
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
    </main>
  );
}
