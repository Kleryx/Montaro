'use client';

import { Button, Callout, EmptyState, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale } from 'next-intl';
import { useState } from 'react';

import { fetchMassifs } from '@/features/explore/api';
import { Link, useRouter } from '@/i18n/navigation';

import { GroupsGate } from '../groups/GroupsGate';
import {
  getGuideStatus,
  guideStatusKey,
  listMyTours,
  listTours,
  type TourFilters,
  toursKey,
} from './client';
import { type Copy, copyFor } from './copy';
import type { Tour } from './schemas';
import { TourMap } from './TourMap';

export function useTourCopy() {
  return copyFor(useLocale());
}

export function priceText(c: Copy, cost: Tour['cost']): string {
  if (!cost) return c.costUnknown;
  return cost.amount === 0 ? c.free : `${cost.amount} ${cost.currency}`;
}

/** The name of a language in the language of the page. */
export function useLanguageName() {
  const locale = useLocale();
  return (code: string) => new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
}

export function TourCard({ tour }: { tour: Tour }) {
  const c = useTourCopy();
  const format = useFormatter();
  const languageName = useLanguageName();
  return (
    <article
      aria-labelledby={`tour-${tour.id}`}
      className="rounded-md border border-border-strong bg-surface p-4"
    >
      <h3 id={`tour-${tour.id}`} className="text-lg font-semibold">
        <Link href={`/tours/${tour.id}`} className="underline">
          {tour.title}
        </Link>
      </h3>
      <p>
        {c.detail.organizer}: {tour.organizer.display_name}
        {tour.guide_verified_at ? ` · ${c.detail.verified(format.dateTime(new Date(tour.guide_verified_at), { dateStyle: 'medium' }))}` : ''}
      </p>
      <p>
        {format.dateTime(new Date(tour.start_at), { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      <p>
        {c.difficulty[tour.difficulty]} ({c.difficultyNote})
        {tour.required_level ? ` · ${c.requiredLevel}: ${c.levels[tour.required_level]}` : ''}
        {tour.language ? ` · ${languageName(tour.language)}` : ''}
      </p>
      <p>
        {c.detail.price}: {priceText(c, tour.cost)}
      </p>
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

const NO_FILTERS: TourFilters = {
  dateFrom: '',
  dateTo: '',
  areaId: '',
  free: false,
  priceMax: '',
  seats: false,
};
const FIELD = 'rounded-md border border-border-strong bg-surface p-3';

function Filters({
  value,
  onChange,
}: {
  value: TourFilters;
  onChange: (next: TourFilters) => void;
}) {
  const c = useTourCopy();
  const massifs = useQuery({
    queryKey: ['group-tours', 'massifs'],
    queryFn: ({ signal }) => fetchMassifs(signal),
    retry: false,
  });
  const set = <K extends keyof TourFilters>(key: K, next: TourFilters[K]) =>
    onChange({ ...value, [key]: next });
  return (
    <form
      aria-label={c.filters.title}
      onSubmit={(event) => event.preventDefault()}
      className="grid gap-3 rounded-md border border-border-strong bg-surface p-4 sm:grid-cols-2"
    >
      <Input
        label={c.filters.dateFrom}
        type="date"
        value={value.dateFrom}
        onChange={(e) => set('dateFrom', e.target.value)}
      />
      <Input
        label={c.filters.dateTo}
        type="date"
        value={value.dateTo}
        onChange={(e) => set('dateTo', e.target.value)}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="tour-filter-massif" className="font-medium">
          {c.filters.massif}
        </label>
        <select
          id="tour-filter-massif"
          className={FIELD}
          value={value.areaId}
          onChange={(e) => set('areaId', e.target.value)}
        >
          <option value="">{c.filters.allMassifs}</option>
          {(massifs.data?.items ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <Input
        label={c.filters.priceMax}
        inputMode="decimal"
        value={value.priceMax}
        disabled={value.free}
        onChange={(e) => set('priceMax', e.target.value)}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={value.free}
          onChange={(e) => set('free', e.target.checked)}
        />
        {c.filters.free}
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={value.seats}
          onChange={(e) => set('seats', e.target.checked)}
        />
        {c.filters.seats}
      </label>
      <div>
        <Button variant="ghost" onClick={() => onChange(NO_FILTERS)}>
          {c.filters.clear}
        </Button>
      </div>
    </form>
  );
}

function PublicTours() {
  const c = useTourCopy();
  const router = useRouter();
  const [filters, setFilters] = useState<TourFilters>(NO_FILTERS);
  const query = useQuery({
    queryKey: [...toursKey, 'list', filters],
    queryFn: ({ signal }) => listTours(filters, signal),
    retry: false,
  });
  return (
    <div className="flex flex-col gap-4">
      <Filters value={filters} onChange={setFilters} />
      {query.isPending ? <p role="status">{c.loading}</p> : null}
      {query.isError ? <Callout variant="critical" title={c.listFailed} /> : null}
      {query.data ? (
        <>
          <TourMap
            tours={query.data.items}
            onPick={(id) => router.push(`/tours/${id}`)}
            label={c.mapLabel}
            hint={c.mapHint}
          />
          {query.data.items.length === 0 ? (
            <EmptyState title={c.empty} illustration="/illustrations/groups.svg" />
          ) : (
            <ul className="flex flex-col gap-3">
              {query.data.items.map((tour) => (
                <li key={tour.id}>
                  <TourCard tour={tour} />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  );
}

/** The tours the person leads or asked a seat on. */
export function MyTours() {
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
          {tour.is_organizer && tour.pending_count ? (
            <p role="status" className="text-sm font-medium">
              {c.detail.pendingCount(tour.pending_count)}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The button that creates a tour, or, for anyone who is not a verified guide, why they cannot. */
export function CreateTourEntry() {
  const c = useTourCopy();
  const status = useQuery({
    queryKey: guideStatusKey,
    queryFn: ({ signal }) => getGuideStatus(signal),
    retry: false,
  });
  if (status.isPending) return null;
  if (status.isError) return <Callout variant="warning" title={c.guideCheckFailed} />;
  if (status.data.verified) {
    return (
      <Link
        href="/tours/new"
        className="inline-flex h-11 items-center rounded-md bg-brand px-4 font-medium text-on-brand"
      >
        {c.create}
      </Link>
    );
  }
  return (
    <p className="text-sm">
      {c.guideOnly}{' '}
      <Link href="/guides/apply" className="underline">
        {c.becomeGuide}
      </Link>
    </p>
  );
}

/** `/tours`: the upcoming guided tours with filters, on a map and in a list. */
export function ToursPage() {
  const c = useTourCopy();
  return (
    <GroupsGate next="/tours">
      {() => (
        <div className="mx-auto flex max-w-4xl flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold">{c.title}</h1>
            <CreateTourEntry />
          </div>
          <p>{c.intro}</p>
          <Callout variant="info" title={c.detail.safetyTitle}>
            {c.noPayment}
          </Callout>
          <PublicTours />
          <Link href="/tours/mine" className="underline">
            {c.myToursLink}
          </Link>
        </div>
      )}
    </GroupsGate>
  );
}
