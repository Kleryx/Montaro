'use client';

import { Button, buttonVariants, Callout, EmptyState } from '@montaro/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import { fetchTripsPage, type Trip, tripsKey } from './api';
import { StatsList } from './TripTotals';

/** The "Trips" tab of `/saved`: the user's multi-day trips and the way to a new one. */
export function TripsTab() {
  const t = useTranslations('trips');
  const query = useInfiniteQuery({
    queryKey: tripsKey,
    queryFn: ({ pageParam, signal }) => fetchTripsPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });

  let body;
  if (query.isPending) {
    body = <p role="status">{t('list.loading')}</p>;
  } else if (query.isError) {
    body = (
      <Callout variant="critical" title={t('list.loadFailed')}>
        <Button type="button" variant="secondary" onClick={() => void query.refetch()}>
          {t('list.retry')}
        </Button>
      </Callout>
    );
  } else {
    const items = query.data.pages.flatMap((page) => page.items);
    body =
      items.length === 0 ? (
        <EmptyState title={t('list.empty')} illustration="/illustrations/plans.svg" />
      ) : (
        <>
          <ul aria-label={t('list.label')} className="flex flex-col gap-3">
            {items.map((trip) => (
              <TripCard key={trip.id} trip={trip} />
            ))}
          </ul>
          {query.hasNextPage ? (
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {t('list.loadMore')}
            </Button>
          ) : null}
        </>
      );
  }

  return (
    <div data-slot="trips-tab" className="flex flex-col gap-4">
      <Link href="/trips/new" className={`${buttonVariants({ variant: 'primary' })} self-start`}>
        {t('list.new')}
      </Link>
      {body}
    </div>
  );
}

function TripCard({ trip }: { trip: Trip }) {
  const t = useTranslations('trips');
  return (
    <li className="rounded-lg border border-border bg-surface p-3 text-text">
      <article aria-labelledby={`trip-${trip.id}`} className="flex flex-col gap-2">
        <h3 id={`trip-${trip.id}`} className="text-base font-semibold">
          {trip.name}
        </h3>
        <p className="text-sm">{t('list.days', { count: trip.days.length })}</p>
        <StatsList stats={trip.totals} compact />
        <Link
          href={`/trips/${encodeURIComponent(trip.id)}`}
          aria-label={t('list.openLabel', { name: trip.name })}
          className="inline-flex min-h-11 items-center self-start rounded-md border border-border-strong px-4 font-medium"
        >
          {t('list.open')}
        </Link>
      </article>
    </li>
  );
}
