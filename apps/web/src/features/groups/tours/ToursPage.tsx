'use client';

import { Callout, EmptyState } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale } from 'next-intl';

import { Link, useRouter } from '@/i18n/navigation';

import { GroupsGate } from '../GroupsGate';
import { listMyTours, listTours, toursKey } from './client';
import { copyFor } from './copy';
import type { Tour } from './schemas';
import { TourMap } from './TourMap';

export function useTourCopy() {
  return copyFor(useLocale());
}

export function TourCard({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const format = useFormatter();
  const cost = tour.cost
    ? tour.cost.amount === 0
      ? c.free
      : `${tour.cost.amount} ${tour.cost.currency}`
    : c.costUnknown;
  return (
    <article
      aria-labelledby={`tour-${tour.id}`}
      className="rounded-md border border-border-strong bg-surface p-4"
    >
      <h3 id={`tour-${tour.id}`} className="text-lg font-semibold">
        <Link href={`/groups/tours/${tour.id}`} className="underline">
          {tour.title}
        </Link>
      </h3>
      <p>
        {format.dateTime(new Date(tour.start_at), { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      <p>
        {c.difficulty[tour.difficulty]} ({c.difficultyNote})
      </p>
      <p>{cost}</p>
      <p className="text-sm text-text-muted">
        {tour.status !== 'published'
          ? c.status[tour.status]
          : tour.seats_left > 0
            ? c.seatsLeft(tour.seats_left)
            : c.full}
      </p>
    </article>
  );
}

function PublicTours() {
  const c = useTourCopy();
  const router = useRouter();
  const query = useQuery({
    queryKey: toursKey,
    queryFn: ({ signal }) => listTours(signal),
    retry: false,
  });
  if (query.isPending) return <p role="status">{c.loading}</p>;
  if (query.isError) return <Callout variant="critical" title={c.listFailed} />;
  const tours = query.data.items;
  return (
    <div className="flex flex-col gap-4">
      <TourMap
        tours={tours}
        onPick={(id) => router.push(`/groups/tours/${id}`)}
        label={c.mapLabel}
        hint={c.mapHint}
      />
      {tours.length === 0 ? (
        <EmptyState title={c.empty} illustration="/illustrations/groups.svg" />
      ) : (
        <ul className="flex flex-col gap-3">
          {tours.map((tour) => (
            <li key={tour.id}>
              <TourCard tour={tour} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MyTours() {
  const c = useTourCopy();
  const query = useQuery({
    queryKey: [...toursKey, 'mine'],
    queryFn: ({ signal }) => listMyTours(signal),
    retry: false,
  });
  if (query.isPending) return <p role="status">{c.loading}</p>;
  if (query.isError) return <Callout variant="critical" title={c.listFailed} />;
  if (query.data.items.length === 0) return <p>{c.mineEmpty}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {query.data.items.map((tour) => (
        <li key={tour.id}>
          <TourCard tour={tour} />
        </li>
      ))}
    </ul>
  );
}

/** `/groups/tours`: the public tours on a map and in a list, and the tours of the user. */
export function ToursPage() {
  const c = useTourCopy();
  return (
    <GroupsGate next="/groups/tours">
      {() => (
        <div className="mx-auto flex max-w-4xl flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold">{c.title}</h1>
            <Link
              href="/groups/tours/new"
              className="inline-flex h-11 items-center rounded-md bg-brand px-4 font-medium text-on-brand"
            >
              {c.create}
            </Link>
          </div>
          <p>{c.intro}</p>
          <PublicTours />
          <section aria-labelledby="my-tours" className="flex flex-col gap-3">
            <h2 id="my-tours" className="text-2xl font-semibold">
              {c.mine}
            </h2>
            <MyTours />
          </section>
          <Link href="/groups" className="underline">
            {c.privateGroups}
          </Link>
        </div>
      )}
    </GroupsGate>
  );
}
