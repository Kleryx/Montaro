'use client';

import { Button, Callout } from '@montaro/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { ApiError } from '@/lib/api';

import {
  type ExitItem,
  exitsKey,
  fetchExits,
  isComputing,
  MAX_RETRIES,
  RETRY_INTERVAL_MS,
} from './api';
import { useExitsOverlay } from './store';

/**
 * Slot of the trail page: automatically computed exit variants, always shown as unverified.
 * The map toggle fills `useExitsOverlay`; `ExitsMapLayer` (inside the map) draws it.
 */
export function ExitsSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-exits');
  const format = useFormatter();
  const [showOnMap, setShowOnMap] = useState(false);
  const setRoutes = useExitsOverlay((state) => state.setRoutes);

  const query = useQuery({
    queryKey: exitsKey(trail.slug),
    queryFn: ({ signal }) => fetchExits(trail.slug, signal),
    retry: false,
    // 202: ask again every 10 s, at most MAX_RETRIES times (the first request is not a retry).
    refetchInterval: (state) =>
      state.state.data &&
      isComputing(state.state.data) &&
      state.state.dataUpdateCount <= MAX_RETRIES
        ? RETRY_INTERVAL_MS
        : false,
  });

  const data = query.data;
  // Successful responses so far. `dataUpdatedAt` is read so that every response re-renders.
  const queryClient = useQueryClient();
  const responses =
    query.dataUpdatedAt > 0
      ? (queryClient.getQueryState(exitsKey(trail.slug))?.dataUpdateCount ?? 0)
      : 0;
  const items = useMemo(() => (data && !isComputing(data) ? data.items : []), [data]);

  const km = (meters: number) =>
    format.number(meters / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const describe = (item: ExitItem): string => {
    const unknown = t('unknown');
    const name = item.to.name ?? unknown;
    let length = unknown;
    if (item.length_m !== null) {
      length =
        Math.round(item.length_m) < 1000
          ? t('lengthM', { value: format.number(Math.round(item.length_m)) })
          : t('lengthKm', { value: km(item.length_m) });
    }
    let duration = unknown;
    if (item.duration_s !== null) {
      const minutes = Math.max(1, Math.round(item.duration_s / 60));
      const hours = Math.floor(minutes / 60);
      duration =
        hours > 0 && minutes % 60 === 0
          ? t('durationHours', { hours })
          : t('durationValue', { hours, minutes: minutes % 60 });
    }
    const ascent = item.ascent_m === null ? unknown : format.number(Math.round(item.ascent_m));
    return t('item', {
      km: km(item.at_distance_m),
      name,
      category: t(`category.${item.to.category}`),
      length,
      duration,
      ascent,
    });
  };

  // Routes for the map, only while the toggle is on; removed when the section goes away.
  useEffect(() => {
    if (!showOnMap) {
      setRoutes([]);
      return;
    }
    setRoutes(
      items.map((item, index) => ({
        id: `exit-${index}`,
        label: t('mapLabel', { name: item.to.name ?? t('unknown') }),
        geometry: item.geometry,
      })),
    );
    return () => setRoutes([]);
  }, [showOnMap, items, setRoutes, t]);

  // The trail was removed or retired: the page itself shows that, not this section.
  if (
    query.error instanceof ApiError &&
    (query.error.status === 404 || query.error.status === 410)
  ) {
    return null;
  }

  let body;
  if (query.isPending) {
    body = <p role="status">{t('loading')}</p>;
  } else if (query.isError) {
    body = (
      <div className="flex flex-col items-start gap-3">
        <Callout variant="warning" title={t('error')} />
        <Button onClick={() => void query.refetch()}>{t('retry')}</Button>
      </div>
    );
  } else if (data && isComputing(data)) {
    body =
      responses > MAX_RETRIES ? (
        <p role="status">{t('slow')}</p>
      ) : (
        <p role="status">{t('computing')}</p>
      );
  } else if (items.length === 0) {
    body = <p>{t('empty')}</p>;
  } else {
    body = (
      <>
        <label className="inline-flex min-h-11 items-center gap-2 font-medium">
          <input
            type="checkbox"
            checked={showOnMap}
            onChange={(event) => setShowOnMap(event.target.checked)}
            className="size-5"
          />
          {t('showOnMap')}
        </label>
        <ul aria-label={t('listLabel')} className="flex flex-col gap-2">
          {items.map((item, index) => (
            <li key={index} className="rounded-md border border-border px-3 py-2">
              {describe(item)}
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <section aria-labelledby="trail-exits-title" className="flex flex-col gap-3">
      <h2 id="trail-exits-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm">{t('notice')}</p>
      {body}
    </section>
  );
}
