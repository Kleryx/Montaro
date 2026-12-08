'use client';

import { Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { fetchPlace, placeKey } from '@/features/places/client';
import { ApiError } from '@/lib/api';

import { cardinal, fetchVisiblePeaks, isObserverCategory, visiblePeaksKey } from './api';
import { PanoramaBand } from './PanoramaBand';

/**
 * Slot of the place page: the named peaks that the terrain model says are visible from a peak or
 * a viewpoint. Other places show nothing. The place itself is read from the page's query cache.
 */
export function VisiblePeaksSection({ placeId }: { placeId: string }) {
  const place = useQuery({
    queryKey: placeKey(placeId),
    queryFn: ({ signal }) => fetchPlace(placeId, signal),
    retry: false,
    staleTime: Infinity,
  });
  if (!place.data || !isObserverCategory(place.data.category)) return null;
  return <VisiblePeaks placeId={placeId} />;
}

function VisiblePeaks({ placeId }: { placeId: string }) {
  const t = useTranslations('visible-peaks');
  const format = useFormatter();
  const query = useQuery({
    queryKey: visiblePeaksKey(placeId),
    queryFn: ({ signal }) => fetchVisiblePeaks(placeId, signal),
    retry: false,
  });

  if (query.isError && query.error instanceof ApiError && query.error.status === 422) return null;

  let body;
  if (query.isPending) {
    body = <p role="status">{t('loading')}</p>;
  } else if (query.isError) {
    const unavailable = query.error instanceof ApiError && query.error.status === 503;
    body = (
      <div className="flex flex-col gap-2">
        <Callout
          variant="warning"
          title={unavailable ? t('errors.unavailable') : t('errors.load')}
        />
        <Button className="self-start" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  } else if (query.data.items.length === 0) {
    body = <p>{t('empty')}</p>;
  } else {
    const peaks = query.data.items;
    body = (
      <>
        <PanoramaBand peaks={peaks} />
        <ol aria-label={t('listLabel')} className="flex flex-col gap-2">
          {peaks.map((peak, index) => (
            <li
              key={peak.poi_id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2"
            >
              <span aria-hidden="true" className="font-semibold tabular-nums">
                {index + 1}.
              </span>
              <span className="font-medium">{peak.name}</span>
              <span>{t('elevation', { value: format.number(Math.round(peak.ele_m)) })}</span>
              <span>
                {t('distance', {
                  value: format.number(peak.distance_m / 1000, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  }),
                })}
              </span>
              <span>
                {t('direction', {
                  cardinal: t(`cardinal.${cardinal(peak.bearing_deg)}`),
                  degrees: format.number(Math.round(peak.bearing_deg)),
                })}
              </span>
            </li>
          ))}
        </ol>
      </>
    );
  }

  return (
    <section aria-labelledby="visible-peaks-title" className="flex flex-col gap-3">
      <h2 id="visible-peaks-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-sm">{t('notice')}</p>
      {body}
      <p className="text-xs text-text-muted">{t('attribution')}</p>
    </section>
  );
}
