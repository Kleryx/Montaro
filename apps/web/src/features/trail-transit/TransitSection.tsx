'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';
import { ApiError } from '@/lib/api';

import { fetchTransit, type StationLink, transitKey, upcomingDays } from './api';

const DAYS = 31;

function useDistance() {
  const format = useFormatter();
  return (meters: number) =>
    meters < 1000
      ? `${format.number(Math.round(meters))} m`
      : `${format.number(meters / 1000, { maximumFractionDigits: 1 })} km`;
}

function StationCard({ link }: { link: StationLink }) {
  const t = useTranslations('trail-transit');
  const distance = useDistance();
  const heading = t(link.end_kind === 'start' ? 'stationStart' : 'stationEnd', {
    name: link.station.name,
    distance: distance(link.distance_m),
  });
  const id = `transit-${link.end_kind}-${link.station.id}`;
  return (
    <article aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-lg font-semibold">
        {heading}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <h4 className="font-medium">{t('arrivals')}</h4>
          {link.arrivals.length === 0 ? (
            <p className="text-sm">{t('noTrains')}</p>
          ) : (
            <ul className="text-sm">
              {link.arrivals.map((a) => (
                <li key={`${a.operator}|${a.train_number}|${a.time}`}>
                  {t('arrival', {
                    time: a.time,
                    train: `${a.category ?? ''} ${a.train_number}`.trim(),
                    from: a.from ?? t('unknown'),
                  })}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h4 className="font-medium">{t('departures')}</h4>
          {link.departures.length === 0 ? (
            <p className="text-sm">{t('noTrains')}</p>
          ) : (
            <ul className="text-sm">
              {link.departures.map((d) => (
                <li key={`${d.operator}|${d.train_number}|${d.time}`}>
                  {t('departure', {
                    time: d.time,
                    train: `${d.category ?? ''} ${d.train_number}`.trim(),
                    to: d.to ?? t('unknown'),
                  })}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  );
}

/** Slot of the trail page: trains at the stations within 3 km of the ends of the trail. */
export function TransitSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-transit');
  const format = useFormatter();
  const days = upcomingDays(DAYS);
  const [date, setDate] = useState(days[0] ?? '');
  const query = useQuery({
    queryKey: transitKey(trail.slug, date),
    queryFn: ({ signal }) => fetchTransit(trail.slug, date, signal),
    retry: false,
  });

  const selector = (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{t('dateLabel')}</span>
      <select
        value={date}
        onChange={(event) => setDate(event.target.value)}
        className="min-h-11 rounded-md border border-border bg-surface px-3"
      >
        {days.map((day) => (
          <option key={day} value={day}>
            {format.dateTime(new Date(`${day}T12:00:00Z`), {
              dateStyle: 'full',
              timeZone: 'UTC',
            })}
          </option>
        ))}
      </select>
    </label>
  );

  let body: React.ReactNode = null;
  if (query.isPending) {
    body = <p>{t('loading')}</p>;
  } else if (query.isError) {
    const outOfRange = query.error instanceof ApiError && query.error.code === 'date_out_of_range';
    body = (
      <>
        <p role="alert">{t(outOfRange ? 'dateOutOfRange' : 'unavailable')}</p>
        {outOfRange ? null : (
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="min-h-11 min-w-11 self-start rounded-md border border-border px-4 font-medium"
          >
            {t('retry')}
          </button>
        )}
      </>
    );
  } else if (query.data.data === null) {
    body = <p>{t('unavailable')}</p>;
  } else if (query.data.stations.length === 0) {
    body = <p>{t('noStation')}</p>;
  } else {
    const startIds = new Set(
      query.data.stations.filter((s) => s.end_kind === 'start').map((s) => s.station.id),
    );
    const shown = query.data.stations.filter(
      (s) => s.end_kind === 'start' || !startIds.has(s.station.id),
    );
    body = (
      <>
        {shown.map((link) => (
          <StationCard key={`${link.end_kind}|${link.station.id}`} link={link} />
        ))}
        <p className="text-sm">{t('straightLine')}</p>
        <p className="text-sm text-text-muted">{query.data.data.source}</p>
      </>
    );
  }

  return (
    <section aria-labelledby="trail-transit-title" className="flex flex-col gap-3">
      <h2 id="trail-transit-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      {selector}
      {body}
      <Link
        href={`/train-day?trail=${encodeURIComponent(trail.slug)}&date=${date}`}
        className="inline-flex min-h-11 items-center self-start underline underline-offset-4"
      >
        {t('planDay')}
      </Link>
      <p className="text-sm text-text-muted">{t('planned')}</p>
      <p className="text-sm text-text-muted">{t('noBuses')}</p>
      <p className="text-sm text-text-muted">{t('osm')}</p>
    </section>
  );
}
