'use client';

import { Callout, UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import type { GeoJSONSource } from 'maplibre-gl';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { fetchPublicPlan } from './shareApi';

const SOURCE = 'shared-plan-line';

function PlanLine({ coordinates }: { coordinates: number[][] }) {
  const { map, styleVersion } = useMap();
  const data = useMemo(
    () => ({
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates },
    }),
    [coordinates],
  );
  useMapLayer({
    id: SOURCE,
    group: 'trips',
    source: { type: 'geojson', data },
    layers: [
      {
        id: `${SOURCE}-casing`,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.8 },
      },
      {
        id: `${SOURCE}-line`,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#C2410C', 'line-width': 4 },
      },
    ],
  });
  useEffect(() => {
    if (!map || styleVersion === 0 || coordinates.length === 0) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data);
    const lons = coordinates.map((c) => c[0] as number);
    const lats = coordinates.map((c) => c[1] as number);
    map.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], {
      padding: 40,
      animate: false,
      maxZoom: 14,
    });
  }, [map, styleVersion, coordinates, data]);
  return null;
}

/** `/plan/shared/<token>`: the plan behind a secret link, without an account. */
export function PublicPlanPage({ token }: { token: string }) {
  const t = useTranslations('plan-share');
  const tPlanner = useTranslations('planner');
  const format = useFormatter();
  const query = useQuery({
    queryKey: ['public-plan', token],
    queryFn: ({ signal }) => fetchPublicPlan(token, signal),
    retry: false,
  });

  if (query.isPending) return <p role="status">{t('public.loading')}</p>;
  if (query.isError) {
    const gone = query.error instanceof ApiError && query.error.status === 404;
    return <Callout variant="critical" title={gone ? t('public.gone') : t('errors.loadFailed')} />;
  }
  const plan = query.data;
  const unknown = <UnknownValue label={t('public.unknown')} />;
  const { length_m: length, ascent_m: ascent, descent_m: descent, duration_s: duration } = plan.stats;
  const hours = duration === null ? null : Math.floor(duration / 3600);
  const minutes = duration === null ? null : Math.round((duration % 3600) / 60);
  const fact = (label: string, value: string | null) => (
    <div>
      <dt className="text-text-muted">{label}</dt>
      <dd className="font-medium">{value ?? unknown}</dd>
    </div>
  );

  return (
    <div className="mx-auto max-w-page space-y-4">
      <h1 className="text-2xl font-semibold">{plan.name}</h1>
      {plan.description ? <p className="whitespace-pre-line">{plan.description}</p> : null}
      <div className="h-[50vh] min-h-80 overflow-hidden rounded-lg border border-border">
        <MapView className="h-full w-full">
          <PlanLine coordinates={plan.geometry.coordinates} />
        </MapView>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-5">
        {fact(
          t('public.profile'),
          tPlanner(`activity.${plan.activity ?? plan.profile}`),
        )}
        {fact(
          t('public.length'),
          length === null
            ? null
            : t('public.km', {
                value: format.number(length / 1000, {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                }),
              }),
        )}
        {fact(
          t('public.ascent'),
          ascent === null ? null : t('public.m', { value: format.number(Math.round(ascent)) }),
        )}
        {fact(
          t('public.descent'),
          descent === null ? null : t('public.m', { value: format.number(Math.round(descent)) }),
        )}
        {fact(
          t('public.duration'),
          hours === null || minutes === null ? null : t('public.hm', { hours, minutes }),
        )}
      </dl>
      <p className="text-sm text-text-muted">
        {t('public.savedOn', {
          date: format.dateTime(new Date(plan.updated_at), { dateStyle: 'medium' }),
        })}{' '}
        {t('public.expiresOn', {
          date: format.dateTime(new Date(plan.expires_at), { dateStyle: 'medium' }),
        })}
      </p>
      <p className="text-sm text-text-muted">{t('public.notSafe')}</p>
      <Link href="/plan" className="inline-flex min-h-11 items-center font-medium underline">
        {t('public.openPlanner')}
      </Link>
    </div>
  );
}
