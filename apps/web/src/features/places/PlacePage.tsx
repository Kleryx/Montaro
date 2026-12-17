'use client';

import { Button, Callout, TooltipProvider, UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { OfflineBanner } from '@/components/OfflineBanner';
import { FavoriteButton } from '@/features/favorites/FavoriteButton';
import { HutStatusSection } from '@/features/hut-status/HutStatusSection';
import { VisiblePeaksSection } from '@/features/visible-peaks/VisiblePeaksSection';
import { ApiError } from '@/lib/api';
import { useOnlineStatus } from '@/lib/online';

import { iconPath, isHut, isPlaceCategory } from './categories';
import { ClimbingFacts } from './Climbing';
import { fetchPlace, placeKey } from './client';
import { NearbyTrails } from './NearbyTrails';
import { NearestWater } from './NearestWater';
import { PlaceMap } from './PlaceMap';
import { PlacePhotos } from './PlacePhotos';
import type { Place } from './schemas';

function Header({ place }: { place: Place }) {
  const t = useTranslations('places');
  const format = useFormatter();
  const category = isPlaceCategory(place.category)
    ? t(`category.${place.category}`)
    : place.category;
  return (
    <header className="flex flex-col gap-2">
      <p className="flex items-center gap-2 text-text-muted">
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        >
          <path d={iconPath(place.category)} />
        </svg>
        <span>{category}</span>
      </p>
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">{place.name ?? t('unnamed')}</h1>
        <TooltipProvider>
          <FavoriteButton kind="place" id={place.id} />
        </TooltipProvider>
      </div>
      <p>
        <span className="font-medium">{t('elevation.label')}: </span>
        {place.ele_m === null ? (
          <UnknownValue label={t('elevation.unknown')} />
        ) : (
          `${format.number(place.ele_m, { useGrouping: true })} m`
        )}
      </p>
    </header>
  );
}

function Loaded({ place }: { place: Place }) {
  const t = useTranslations('places');
  const tHut = useTranslations('hut-status');
  const [lon, lat] = place.geometry.coordinates;
  const name = place.name ?? t('unnamed');
  return (
    <div className="mx-auto flex max-w-page flex-col gap-6">
      <Header place={place} />
      <PlaceMap lon={lon} lat={lat} name={name} />
      <VisiblePeaksSection placeId={place.id} />
      <PlacePhotos placeId={place.id} name={name} />
      {place.category === 'wilderness_hut' ? (
        <Callout variant="info" title={tHut('refugeNotice')} />
      ) : isHut(place.category) ? (
        <Callout variant="info" title={t('hutNotice')} />
      ) : null}
      {place.category === 'climbing_crag' ? <ClimbingFacts place={place} /> : null}
      <HutStatusSection placeId={place.id} />
      <NearestWater placeId={place.id} lon={lon} lat={lat} />
      <section aria-labelledby="place-areas" className="flex flex-col gap-2">
        <h2 id="place-areas" className="text-xl font-semibold">
          {t('areas.title')}
        </h2>
        {place.areas.length === 0 ? (
          <UnknownValue label={t('areas.none')} />
        ) : (
          <ul className="flex flex-wrap gap-2">
            {place.areas.map((area) => (
              <li key={area.id} className="rounded-md border border-border px-3 py-2">
                {area.name ?? t('areas.unnamed')}{' '}
                <span className="text-text-muted">
                  (
                  {area.kind === 'county' ||
                  area.kind === 'protected_area' ||
                  area.kind === 'massif'
                    ? t(`areas.kind.${area.kind}`)
                    : area.kind}
                  )
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <NearbyTrails placeId={place.id} initialTrails={place.trails} />
      <section aria-labelledby="place-source" className="flex flex-col gap-1 text-sm">
        <h2 id="place-source" className="text-xl font-semibold">
          {t('source.title')}
        </h2>
        <p>
          {t('source.text')} {t('source.attribution')}.
        </p>
        <a
          href={place.source.osm_url}
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center underline"
        >
          {t('source.link')}
        </a>
      </section>
    </div>
  );
}

export function PlacePage({ id }: { id: string }) {
  const t = useTranslations('places');
  const online = useOnlineStatus();
  const query = useQuery({
    queryKey: placeKey(id),
    queryFn: ({ signal }) => fetchPlace(id, signal),
    retry: false,
  });

  if (query.isPending) return <p role="status">{t('loading')}</p>;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <Callout variant="warning" title={t('errors.notFound')} />;
    }
    if (!online) return <OfflineBanner />;
    return (
      <div className="space-y-3">
        <Callout variant="critical" title={t('errors.load')} />
        <Button onClick={() => void query.refetch()}>{t('retry')}</Button>
      </div>
    );
  }
  return <Loaded place={query.data} />;
}
