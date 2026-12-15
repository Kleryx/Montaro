'use client';

import { Button, Callout, EmptyState, Skeleton, Slider } from '@montaro/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { fetchPlaceTrails, placeTrailsKey } from './client';
import type { PlaceTrail } from './schemas';
import { TrailCard } from './TrailCard';

export const DEFAULT_RADIUS_M = 200;
const MIN_RADIUS_M = 50;
const MAX_RADIUS_M = 5000;
const STEP_M = 50;
const DEBOUNCE_MS = 300;

/**
 * "Trails nearby" of a place (#1090): a slider sets what counts as nearby (200 m at first). The
 * list is requested again only after the slider rests for a moment, and a loading animation shows
 * while the new radius loads.
 */
export function NearbyTrails({
  placeId,
  initialTrails,
}: {
  placeId: string;
  /** The trails the place detail already holds, for the default radius. */
  initialTrails: PlaceTrail[];
}) {
  const t = useTranslations('places');
  const format = useFormatter();
  const [radius, setRadius] = useState(DEFAULT_RADIUS_M);
  const [debounced, setDebounced] = useState(DEFAULT_RADIUS_M);

  useEffect(() => {
    if (radius === debounced) return;
    const timer = setTimeout(() => setDebounced(radius), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [radius, debounced]);

  const query = useQuery({
    queryKey: placeTrailsKey(placeId, debounced),
    queryFn: ({ signal }) => fetchPlaceTrails(placeId, debounced, signal),
    initialData:
      debounced === DEFAULT_RADIUS_M ? { radius_m: DEFAULT_RADIUS_M, items: initialTrails } : undefined,
    placeholderData: keepPreviousData,
    retry: false,
  });

  const formatRadius = (value: number) =>
    value >= 1000
      ? `${format.number(value / 1000, { maximumFractionDigits: 2 })} km`
      : `${format.number(value)} m`;
  const loading = radius !== debounced || query.isFetching;
  const items = query.data?.items ?? [];

  return (
    <section aria-labelledby="place-trails" className="flex flex-col gap-3">
      <h2 id="place-trails" className="text-xl font-semibold">
        {t('trails.title')}
      </h2>
      <Slider
        label={t('trails.radius')}
        value={[radius]}
        onValueChange={([value]) => setRadius(value ?? DEFAULT_RADIUS_M)}
        min={MIN_RADIUS_M}
        max={MAX_RADIUS_M}
        step={STEP_M}
        formatValue={formatRadius}
      />
      {query.isError ? (
        <div className="space-y-3">
          <Callout variant="critical" title={t('trails.error')} />
          <Button onClick={() => void query.refetch()}>{t('retry')}</Button>
        </div>
      ) : loading ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <span className="sr-only">{t('trails.loading')}</span>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title={t('trails.empty', { radius: formatRadius(debounced) })}
          headingLevel={3}
          illustration="/illustrations/search.svg"
        />
      ) : (
        <>
          <p className="text-sm text-text-muted">{t('trails.count', { count: items.length })}</p>
          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <li key={item.trail.id}>
                <TrailCard item={item} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
