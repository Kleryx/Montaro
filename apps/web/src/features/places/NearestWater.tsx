'use client';

import { Button, UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { z } from 'zod';

import { cardinal } from '@/features/visible-peaks/api';
import { Link } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api';

import { iconPath } from './categories';

/** The furthest the API searches around a point. */
const RADIUS_M = 20_000;
const WATER_CATEGORIES = ['spring', 'drinking_water'] as const;

const nearbySchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      category: z.string(),
      name: z.string().nullable(),
      ele_m: z.number().nullable(),
      distance_m: z.number(),
      bearing_deg: z.number(),
    }),
  ),
});

function fetchNearestWater(placeId: string, lon: number, lat: number, signal?: AbortSignal) {
  const params = new URLSearchParams({
    lon: String(lon),
    lat: String(lat),
    radius_m: String(RADIUS_M),
    categories: WATER_CATEGORIES.join(','),
    limit: '3',
  });
  return apiFetch(`/api/v1/pois/nearby?${params.toString()}`, { schema: nearbySchema, signal }).then(
    // A spring's own page shows the next source, not itself.
    ({ items }) => items.filter((item) => item.id !== placeId)[0] ?? null,
  );
}

/**
 * The closest spring or drinking-water point mapped in OpenStreetMap, within 20 km. Nothing is
 * promised about the water itself: springs dry up and are not always safe to drink.
 */
export function NearestWater({ placeId, lon, lat }: { placeId: string; lon: number; lat: number }) {
  const t = useTranslations('places');
  const tPeaks = useTranslations('visible-peaks');
  const format = useFormatter();
  const query = useQuery({
    queryKey: ['places', placeId, 'nearest-water'],
    queryFn: ({ signal }) => fetchNearestWater(placeId, lon, lat, signal),
  });

  let body;
  if (query.isPending) {
    body = <p role="status">{t('water.loading')}</p>;
  } else if (query.isError) {
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <p>{t('water.failed')}</p>
        <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
          {t('water.retry')}
        </Button>
      </div>
    );
  } else if (query.data === null) {
    body = <UnknownValue label={t('water.none', { km: RADIUS_M / 1000 })} />;
  } else {
    const water = query.data;
    const km = water.distance_m / 1000;
    body = (
      <Link
        href={`/places/${water.id}`}
        className="flex items-center gap-4 rounded-card border border-border px-4 py-3 transition-colors hover:border-text"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,#3B8FD9_16%,transparent)] text-[#3B8FD9]">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          >
            <path d={iconPath(water.category)} />
          </svg>
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">
            {water.name ?? t(`category.${water.category}`)}
          </span>
          {/* Without a name the title is already the category; only the altitude is left. */}
          {water.name !== null || water.ele_m !== null ? (
            <span className="text-sm text-text-muted">
              {[
                water.name === null ? null : t(`category.${water.category}`),
                water.ele_m === null ? null : `${format.number(Math.round(water.ele_m))} m`,
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
          ) : null}
        </span>
        <span className="flex flex-col items-end text-sm tabular-nums">
          <span className="font-semibold">
            {km < 1
              ? t('water.meters', { value: format.number(Math.round(water.distance_m / 10) * 10) })
              : t('water.km', {
                  value: format.number(km, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                })}
          </span>
          <span className="text-text-muted">
            {t('water.direction', { cardinal: tPeaks(`cardinal.${cardinal(water.bearing_deg)}`) })}
          </span>
        </span>
      </Link>
    );
  }

  return (
    <section aria-labelledby="place-water" className="flex flex-col gap-3">
      <h2 id="place-water" className="text-xl font-semibold">
        {t('water.title')}
      </h2>
      {body}
      <p className="text-xs text-text-muted">{t('water.notice')}</p>
    </section>
  );
}
