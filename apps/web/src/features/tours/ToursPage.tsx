'use client';

import { Button, Callout, Checkbox, EmptyState, Input, Select, Slider } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import { fetchMassifs } from '@/features/explore/api';
import { Avatar } from '@/features/community/shared';
import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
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
import { DifficultyBars, StatusBadge, useDaysUntil } from './TourBits';
import { AscentIcon, RouteIcon } from '@/features/explore/TrailCard';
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

function km(meters: number, locale: string) {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(meters / 1000)} km`;
}

/**
 * One tour: the trail's cover (or its map) with the date on it, the title and the trail, the
 * trail's length and ascent, the guide, the seats left and the price. The whole card opens the
 * tour; hovering it highlights the route on the map.
 */
export function TourCard({
  tour,
  active = false,
  onHover,
}: {
  tour: Tour;
  active?: boolean;
  onHover?: (id: string | null) => void;
}) {
  const c = useTourCopy();
  const locale = useLocale();
  const format = useFormatter();
  const languageName = useLanguageName();
  const daysUntil = useDaysUntil();
  const start = new Date(tour.start_at);
  const trail = tour.trail;
  const cover = trail?.cover ?? null;
  const open = tour.status === 'published';
  const seats = !open ? c.status[tour.status] : tour.seats_left > 0 ? c.seatsLeft(tour.seats_left) : c.full;
  const price = priceText(c, tour.cost);
  return (
    <article
      aria-labelledby={`tour-${tour.id}`}
      onMouseEnter={() => onHover?.(tour.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(tour.id)}
      onBlur={() => onHover?.(null)}
      className={`relative flex overflow-hidden rounded-lg border bg-surface text-text transition-shadow hover:shadow-raised ${
        active ? 'border-brand ring-2 ring-brand' : 'border-border hover:border-border-strong'
      }`}
    >
      <div className="relative w-32 shrink-0 bg-surface-muted sm:w-44">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage
          <img
            src={cover.urls.medium_1024}
            alt={cover.alt_text ?? ''}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
        ) : trail?.slug ? (
          <TrailMapCover slug={trail.slug} name={trail.name} className="absolute inset-0 size-full" />
        ) : null}
        <div className="absolute top-2 left-2 flex min-w-12 flex-col items-center rounded-md bg-surface/95 px-2 py-1 leading-none shadow-raised">
          <span className="text-xl font-bold tabular-nums">{format.dateTime(start, { day: 'numeric' })}</span>
          <span className="text-xs font-medium text-text-muted">
            {format.dateTime(start, { month: 'short' })}
          </span>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3 sm:p-4">
        <div className="min-w-0">
          <StatusBadge c={c} tour={tour} className="float-right ml-2" />
          <h3 id={`tour-${tour.id}`} className="line-clamp-2 text-base leading-snug font-bold">
            <Link
              href={`/tours/${tour.id}`}
              className="after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {tour.title}
            </Link>
          </h3>
          <p className="truncate text-sm text-text-muted">
            <span className="font-medium text-brand">{daysUntil(tour.start_at)}</span>
            {' · '}
            {format.dateTime(start, { weekday: 'long', hour: '2-digit', minute: '2-digit' })}
            {trail ? ` · ${trail.name}` : ''}
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
          <li className="mr-1">
            <DifficultyBars c={c} difficulty={tour.difficulty} />
          </li>
          {trail?.length_m != null ? (
            <li className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 tabular-nums [&_svg]:size-3.5">
              <RouteIcon />
              {km(trail.length_m, locale)}
            </li>
          ) : null}
          {trail?.ascent_m != null ? (
            <li className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 tabular-nums [&_svg]:size-3.5">
              <AscentIcon />
              {format.number(Math.round(trail.ascent_m))} m
            </li>
          ) : null}
          {tour.required_level ? (
            <li className="rounded-full bg-surface-muted px-2 py-0.5">{c.levels[tour.required_level]}</li>
          ) : null}
          {tour.language ? (
            <li className="rounded-full bg-surface-muted px-2 py-0.5">{languageName(tour.language)}</li>
          ) : null}
        </ul>
        <div className="mt-auto flex items-end justify-between gap-3">
          <div className="min-w-0 text-sm">
            <p className="flex min-w-0 items-center gap-2">
              <Avatar author={tour.organizer} size={24} />
              <span className="sr-only">{c.guide}: </span>
              <span className="truncate font-medium">{tour.organizer.display_name}</span>
              {tour.guide_verified_at ? (
                <span className="ml-1 text-brand" title={c.verifiedGuide}>
                  ✓<span className="sr-only">{c.verifiedGuide}</span>
                </span>
              ) : null}
            </p>
            <p className={tour.seats_left > 0 && open ? 'text-text-muted' : 'font-medium text-critical'}>
              {seats}
            </p>
          </div>
          <p className="shrink-0 text-right leading-tight">
            <span className="block text-lg font-bold tabular-nums">{price}</span>
            {tour.cost && tour.cost.amount > 0 ? (
              <span className="text-xs text-text-muted">{c.perPerson}</span>
            ) : null}
          </p>
        </div>
      </div>
    </article>
  );
}

const PRICE_CAP = 500;
const PRICE_STEP = 10;

const NO_FILTERS: TourFilters = {
  dateFrom: '',
  dateTo: '',
  areaId: '',
  free: false,
  priceMax: '',
  seats: false,
};

function priceOf(value: TourFilters): number {
  if (value.free) return 0;
  const n = Number(value.priceMax);
  return value.priceMax === '' || !Number.isFinite(n) ? PRICE_CAP : Math.min(n, PRICE_CAP);
}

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
  // The slider moves freely; the list asks again only once it stops.
  const [price, setPrice] = useState(() => priceOf(value));
  const committed = priceOf(value);
  const [seen, setSeen] = useState(committed);
  if (seen !== committed) {
    setSeen(committed);
    setPrice(committed);
  }
  useEffect(() => {
    if (price === committed) return;
    const timer = window.setTimeout(() => {
      onChange({
        ...value,
        free: price === 0,
        priceMax: price === 0 || price >= PRICE_CAP ? '' : String(price),
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [price, committed, value, onChange]);
  const priceLabel = (n: number) =>
    n === 0 ? c.free : n >= PRICE_CAP ? c.filters.priceAny : `${n} RON`;
  const active =
    value.dateFrom || value.dateTo || value.areaId || value.free || value.priceMax || value.seats;
  return (
    <form
      aria-label={c.filters.title}
      onSubmit={(event) => event.preventDefault()}
      className="grid grid-cols-2 items-end gap-x-3 gap-y-2 rounded-lg border border-border bg-surface p-3 sm:grid-cols-3"
    >
      <Select
        id="tour-filter-massif"
        compact
        className="col-span-2 sm:col-span-1"
        label={c.filters.massif}
        value={value.areaId}
        onValueChange={(next) => set('areaId', next)}
        options={[
          { value: '', label: c.filters.allMassifs },
          ...(massifs.data?.items ?? []).map((m) => ({ value: m.id, label: m.name })),
        ]}
      />
      <Input
        compact
        label={c.filters.dateFrom}
        type="date"
        value={value.dateFrom}
        onChange={(e) => set('dateFrom', e.target.value)}
      />
      <Input
        compact
        label={c.filters.dateTo}
        type="date"
        value={value.dateTo}
        onChange={(e) => set('dateTo', e.target.value)}
      />
      <Slider
        compact
        className="col-span-2 sm:col-span-1"
        label={c.filters.priceMax}
        min={0}
        max={PRICE_CAP}
        step={PRICE_STEP}
        value={[price]}
        onValueChange={([next]) => setPrice(next ?? PRICE_CAP)}
        formatValue={priceLabel}
      />
      <div className="col-span-2 flex flex-wrap items-center gap-2">
        <Checkbox
          label={c.filters.seats}
          checked={value.seats}
          onCheckedChange={(next) => set('seats', next === true)}
        />
        {active ? (
          <Button variant="ghost" className="ml-auto" onClick={() => onChange(NO_FILTERS)}>
            {c.filters.clear}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function PublicTours({ header }: { header: ReactNode }) {
  const c = useTourCopy();
  const router = useRouter();
  const [filters, setFilters] = useState<TourFilters>(NO_FILTERS);
  const [active, setActive] = useState<string | null>(null);
  const query = useQuery({
    queryKey: [...toursKey, 'list', filters],
    queryFn: ({ signal }) => listTours(filters, signal),
    retry: false,
    placeholderData: (previous) => previous,
  });
  const pick = useCallback((id: string) => router.push(`/tours/${id}`), [router]);
  const tours = query.data?.items ?? [];
  return (
    // On a phone: heading, map, then filters and list. On a wide screen the map takes the right
    // column from the top, level with the heading.
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:grid-rows-[auto_1fr] lg:gap-x-6">
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">{header}</div>
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2">
        <Filters value={filters} onChange={setFilters} />
        {query.isPending ? <p role="status">{c.loading}</p> : null}
        {query.isError ? <Callout variant="critical" title={c.listFailed} /> : null}
        {query.data ? (
          tours.length === 0 ? (
            <EmptyState title={c.empty} illustration="/illustrations/groups.svg" />
          ) : (
            <>
              <p className="text-sm text-text-muted" role="status">
                {c.count(tours.length)}
              </p>
              <ul className="flex flex-col gap-3">
                {tours.map((tour) => (
                  <li key={tour.id}>
                    <TourCard tour={tour} active={active === tour.id} onHover={setActive} />
                  </li>
                ))}
              </ul>
            </>
          )
        ) : null}
      </div>
      <TourMap
        tours={tours}
        active={active}
        onPick={pick}
        onHover={setActive}
        label={c.mapLabel}
        hint={c.mapHint}
        overviewLabel={c.mapShowAll}
        className="h-80 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start lg:sticky lg:top-24 lg:h-[calc(100dvh-8rem)]"
      />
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
        <div className="mx-auto flex max-w-page-wide flex-col gap-6">
          {/* The heading sits in the list column, so the map starts level with it. */}
          <PublicTours
            header={
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="text-3xl font-bold">{c.title}</h1>
                  <CreateTourEntry />
                </div>
                <p>{c.intro}</p>
              </>
            }
          />
          <Link href="/tours/mine" className="underline">
            {c.myToursLink}
          </Link>
          {/* At the end, and short: the money goes to the guide, in person (#1268). */}
          <Callout variant="info" title={c.detail.safetyTitle}>
            {c.paymentNote}
          </Callout>
        </div>
      )}
    </GroupsGate>
  );
}
