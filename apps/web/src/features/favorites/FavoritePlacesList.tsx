'use client';

import { Callout, Skeleton, TooltipProvider } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { iconPath, isPlaceCategory } from '@/features/places/categories';
import { Link } from '@/i18n/navigation';

import { favoritePlacesKey, fetchFavoritePlaces } from './api';
import { FavoriteButton } from './FavoriteButton';

/** Peaks, huts and other places marked with the heart, newest first. */
export function FavoritePlacesList() {
  const t = useTranslations('saved');
  const tPlaces = useTranslations('places');
  const format = useFormatter();
  const query = useQuery({
    queryKey: favoritePlacesKey,
    queryFn: ({ signal }) => fetchFavoritePlaces(signal),
  });

  if (query.isPending) return <Skeleton className="h-24" label={t('places.loading')} />;
  if (query.isError) return <Callout variant="critical" title={t('places.loadFailed')} />;
  if (query.data.items.length === 0) return <p className="text-text-muted">{t('places.empty')}</p>;

  return (
    <TooltipProvider>
      <ul aria-label={t('places.listLabel')} className="grid gap-2 sm:grid-cols-2">
        {query.data.items.map((place) => (
          <li
            key={place.id}
            className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-muted">
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              >
                <path d={iconPath(place.category)} />
              </svg>
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <Link
                href={`/places/${encodeURIComponent(place.id)}`}
                className="truncate font-semibold underline-offset-2 hover:underline"
              >
                {place.name ?? tPlaces('unnamed')}
              </Link>
              <span className="text-sm text-text-muted">
                {isPlaceCategory(place.category)
                  ? tPlaces(`category.${place.category}`)
                  : place.category}
                {place.ele_m !== null ? ` · ${format.number(place.ele_m)} m` : ''}
              </span>
            </div>
            <FavoriteButton kind="place" id={place.id} />
          </li>
        ))}
      </ul>
    </TooltipProvider>
  );
}
