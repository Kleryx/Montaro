'use client';

import { Button, Callout, Input, Select, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { fetchPeaks, peaksKey } from './api';
import {
  fetchMassifs,
  fetchPeaksPage,
  type IndexPeak,
  massifsKey,
  PEAK_SORTS,
  type PeakSort,
  type PeaksFilters,
  peaksIndexKey,
} from './index-api';

const MIN_ELEVATIONS = ['1000', '1500', '2000', '2500'];

function PeakItem({ peak, climbed }: { peak: IndexPeak; climbed: boolean }) {
  const t = useTranslations('peaks-index');
  const format = useFormatter();
  const unknown = t('eleUnknown');
  return (
    <li>
      <Link
        href={`/places/${peak.id}`}
        className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border p-3 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand"
      >
        <span className="flex flex-col">
          <span className="font-semibold">{peak.name}</span>
          <span className="text-sm text-text-muted">
            {peak.massif ?? t('massifUnknown')}
            {peak.distance_m != null
              ? ` · ${t('distance', { km: format.number(peak.distance_m / 1000, { maximumFractionDigits: 1 }) })}`
              : ''}
          </span>
        </span>
        <span className="flex items-baseline gap-3 text-sm">
          {climbed ? <span className="font-medium text-brand">{t('climbed')}</span> : null}
          <span>
            {peak.ele_m === null ? unknown : t('ele', { ele: format.number(Math.round(peak.ele_m)) })}
          </span>
        </span>
      </Link>
    </li>
  );
}

/** The index of the named peaks: search, massif and altitude filters, sorting, one page at a time. */
export function PeaksIndex() {
  const t = useTranslations('peaks-index');
  const format = useFormatter();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [massifId, setMassifId] = useState('');
  const [minEle, setMinEle] = useState('');
  const [sort, setSort] = useState<PeakSort>('ele');
  const [position, setPosition] = useState<PeaksFilters['position']>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setQ(text), 300);
    return () => clearTimeout(id);
  }, [text]);

  const filters: PeaksFilters = { q, massifId, minEle, sort, position };
  const list = useInfiniteQuery({
    queryKey: peaksIndexKey(filters),
    queryFn: ({ pageParam, signal }) => fetchPeaksPage(filters, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
  });
  const massifs = useQuery({ queryKey: massifsKey, queryFn: ({ signal }) => fetchMassifs(signal) });
  // Peaks climbed by the signed-in user; for a visitor the request fails and nothing is marked.
  const mine = useQuery({
    queryKey: peaksKey(null),
    queryFn: ({ signal }) => fetchPeaks(null, signal),
    retry: false,
  });
  const climbedIds = new Set(mine.data?.items.map((item) => item.poi.id));

  function locate() {
    setLocationError(false);
    if (!navigator.geolocation) {
      setLocationError(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setLocating(false);
        setPosition({ lon: result.coords.longitude, lat: result.coords.latitude });
        setSort('distance');
      },
      () => {
        setLocating(false);
        setLocationError(true);
      },
      { maximumAge: 60_000, timeout: 10_000 },
    );
  }

  const sortLabels: Record<PeakSort, string> = {
    ele: t('sort.ele'),
    name: t('sort.name'),
    distance: t('sort.distance'),
  };
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;

  let body;
  if (list.isPending) {
    body = <Skeleton className="h-64" label={t('loading')} />;
  } else if (list.isError) {
    body = (
      <Callout variant="critical" title={t('loadFailed')}>
        <Button variant="secondary" onClick={() => void list.refetch()}>
          {t('retry')}
        </Button>
      </Callout>
    );
  } else if (items.length === 0) {
    body = <p>{t('empty')}</p>;
  } else {
    body = (
      <>
        <p className="text-sm text-text-muted">{t('count', { count: total })}</p>
        <ul className="flex flex-col gap-2">
          {items.map((peak) => (
            <PeakItem key={peak.id} peak={peak} climbed={climbedIds.has(peak.id)} />
          ))}
        </ul>
        {list.hasNextPage ? (
          <Button
            variant="secondary"
            className="self-center"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {t('more')}
          </Button>
        ) : null}
        {list.isFetchNextPageError ? (
          <Callout variant="critical" title={t('loadFailed')} />
        ) : null}
      </>
    );
  }

  return (
    <main className="mx-auto flex max-w-page flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <p className="text-sm text-text-muted">{t('intro')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label={t('search.label')}
          placeholder={t('search.placeholder')}
          autoComplete="off"
          maxLength={100}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Select
          label={t('sort.label')}
          value={sort}
          onValueChange={(value) => setSort(value as PeakSort)}
          options={PEAK_SORTS.filter((value) => value !== 'distance' || position !== null).map(
            (value) => ({ value, label: sortLabels[value] }),
          )}
        />
        <Select
          label={t('massif.label')}
          value={massifId}
          onValueChange={setMassifId}
          options={[
            { value: '', label: t('massif.all') },
            ...(massifs.data?.items ?? []).map((massif) => ({ value: massif.id, label: massif.name })),
          ]}
        />
        <Select
          label={t('minEle.label')}
          value={minEle}
          onValueChange={setMinEle}
          options={[
            { value: '', label: t('minEle.any') },
            ...MIN_ELEVATIONS.map((value) => ({
              value,
              label: t('minEle.option', { ele: format.number(Number(value)) }),
            })),
          ]}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={locate} disabled={locating}>
          {locating ? t('locating') : t('useLocation')}
        </Button>
        <span className="text-sm text-text-muted">{t('locationHint')}</span>
      </div>
      {locationError ? <Callout variant="critical" title={t('locationFailed')} /> : null}
      <div aria-live="polite" className="flex flex-col gap-3">
        {body}
      </div>
      <p className="text-xs text-text-muted">{t('attribution')}</p>
    </main>
  );
}
