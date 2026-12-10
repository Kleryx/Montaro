'use client';

import { Button, Callout, Card, EmptyState, UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { OfflineBanner } from '@/components/OfflineBanner';
import { HutStatusSection } from '@/features/hut-status/HutStatusSection';
import { VisiblePeaksSection } from '@/features/visible-peaks/VisiblePeaksSection';
import { ApiError } from '@/lib/api';
import { useOnlineStatus } from '@/lib/online';

import { iconPath, isHut, isPlaceCategory } from './categories';
import { ClimbingFacts } from './Climbing';
import { fetchPlace, placeKey } from './client';
import { PlaceMap } from './PlaceMap';
import { PlacePhotos } from './PlacePhotos';
import type { Place } from './schemas';
import { TrailCard } from './TrailCard';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
      <dt className="font-medium sm:w-48">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Facts({ place }: { place: Place }) {
  const t = useTranslations('places');
  const { facts } = place;
  const unknown = <UnknownValue label={t('facts.unknown')} />;
  return (
    <Card title={t('facts.title')} headingLevel={2}>
      <dl className="flex flex-col gap-3">
        <Fact label={t('facts.openingHours')}>{facts.opening_hours ?? unknown}</Fact>
        <Fact label={t('facts.website')}>
          {facts.website ? (
            <a
              href={facts.website}
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-11 items-center break-all underline"
            >
              {facts.website}
            </a>
          ) : (
            unknown
          )}
        </Fact>
        <Fact label={t('facts.phone')}>
          {facts.phone ? (
            <a
              href={`tel:${facts.phone.replace(/[^+\d]/g, '')}`}
              className="inline-flex min-h-11 items-center underline"
            >
              {facts.phone}
            </a>
          ) : (
            unknown
          )}
        </Fact>
        <Fact label={t('facts.capacity')}>
          {facts.capacity === null ? unknown : t('facts.capacityValue', { count: facts.capacity })}
        </Fact>
        <Fact label={t('facts.drinkingWater')}>
          {facts.drinking_water === null
            ? unknown
            : facts.drinking_water
              ? t('facts.yes')
              : t('facts.no')}
        </Fact>
      </dl>
    </Card>
  );
}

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
      <h1 className="text-3xl font-bold">{place.name ?? t('unnamed')}</h1>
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
  const [lon, lat] = place.geometry.coordinates;
  const name = place.name ?? t('unnamed');
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Header place={place} />
      <PlaceMap lon={lon} lat={lat} name={name} />
      <PlacePhotos placeId={place.id} name={name} />
      {isHut(place.category) ? <Callout variant="info" title={t('hutNotice')} /> : null}
      <Facts place={place} />
      {place.category === 'climbing_crag' ? <ClimbingFacts place={place} /> : null}
      <HutStatusSection placeId={place.id} />
      <VisiblePeaksSection placeId={place.id} />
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
      <section aria-labelledby="place-trails" className="flex flex-col gap-3">
        <h2 id="place-trails" className="text-xl font-semibold">
          {t('trails.title')}
        </h2>
        {place.trails.length === 0 ? (
          <EmptyState title={t('trails.empty')} headingLevel={3} illustration="/illustrations/search.svg" />
        ) : (
          <>
            <p className="text-sm text-text-muted">
              {t('trails.count', { count: place.trails.length })}
            </p>
            <ul className="flex flex-col gap-3">
              {place.trails.map((item) => (
                <li key={item.trail.id}>
                  <TrailCard item={item} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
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
