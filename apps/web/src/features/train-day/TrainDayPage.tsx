'use client';

import { Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { fetchTrail, trailKey } from '@/features/trail-page/api';
import {
  fetchTransit,
  type StationLink,
  transitKey,
  upcomingDays,
} from '@/features/trail-transit/api';

import { planDay, returnOptions, returnState, toClock } from './plan';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function Message({ title, text, slug }: { title: string; text: string; slug?: string }) {
  const t = useTranslations('train-day');
  return (
    <section className="mx-auto flex max-w-3xl flex-col items-start gap-3 p-4">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p role="alert">{text}</p>
      {slug ? (
        <Link
          href={`/trails/${slug}`}
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          {t('backToTrail')}
        </Link>
      ) : null}
    </section>
  );
}

/** `/train-day?trail=<slug>&date=YYYY-MM-DD`: arrival, estimated trail time and the way back. */
export function TrainDayPage() {
  const t = useTranslations('train-day');
  const format = useFormatter();
  const params = useSearchParams();
  const slug = params.get('trail');
  const requested = params.get('date');
  const date = requested && DATE_PATTERN.test(requested) ? requested : (upcomingDays(1)[0] ?? '');
  const [chosen, setChosen] = useState<string | null>(null);

  const trail = useQuery({
    queryKey: trailKey(slug ?? ''),
    queryFn: ({ signal }) => fetchTrail(slug ?? '', signal),
    enabled: Boolean(slug),
    retry: false,
  });
  const transit = useQuery({
    queryKey: transitKey(slug ?? '', date),
    queryFn: ({ signal }) => fetchTransit(slug ?? '', date, signal),
    enabled: Boolean(slug),
    retry: false,
  });

  if (!slug) return <Message title={t('title')} text={t('missingTrail')} />;
  if (trail.isPending || transit.isPending) {
    return (
      <section className="mx-auto max-w-3xl p-4">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p>{t('loading')}</p>
      </section>
    );
  }
  if (trail.isError) {
    const missing = trail.error instanceof ApiError && trail.error.status === 404;
    return <Message title={t('title')} text={t(missing ? 'trailNotFound' : 'trailFailed')} />;
  }
  if (transit.isError) {
    const outOfRange =
      transit.error instanceof ApiError && transit.error.code === 'date_out_of_range';
    return (
      <Message
        title={t('heading', { name: trail.data.name })}
        text={t(outOfRange ? 'dateOutOfRange' : 'transitUnavailable')}
        slug={slug}
      />
    );
  }
  if (transit.data.data === null) {
    return (
      <Message
        title={t('heading', { name: trail.data.name })}
        text={t('transitUnavailable')}
        slug={slug}
      />
    );
  }

  const stations = transit.data.stations;
  const startLink: StationLink | undefined = stations.find((s) => s.end_kind === 'start');
  const endLink: StationLink | undefined =
    stations.find((s) => s.end_kind === 'end') ?? (trail.data.is_loop ? startLink : undefined);
  if (!startLink) {
    return (
      <Message
        title={t('heading', { name: trail.data.name })}
        text={t('noStation')}
        slug={slug}
      />
    );
  }

  const arrival = startLink.arrivals.find(
    (a) => `${a.operator}|${a.train_number}|${a.time}` === chosen,
  );
  const plan = arrival ? planDay(arrival.time, startLink.distance_m, trail.data.duration_s) : null;
  const options =
    plan && plan.endMin !== null && endLink ? returnOptions(endLink.departures, plan.endMin) : [];
  const state = plan && plan.endMin !== null && endLink ? returnState(options) : null;

  const events: { time: string; text: string }[] = [];
  if (arrival && plan) {
    events.push({ time: arrival.time, text: t('eventArrival', { train: arrival.train_number }) });
    events.push({ time: toClock(plan.startMin), text: t('eventStart') });
    if (plan.endMin !== null) events.push({ time: toClock(plan.endMin), text: t('eventEnd') });
    const next = options[0];
    if (next) {
      events.push({
        time: next.departure.time,
        text: t('eventDeparture', { train: next.departure.train_number }),
      });
    }
  }

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">{t('heading', { name: trail.data.name })}</h1>
      <p>
        {format.dateTime(new Date(`${date}T12:00:00Z`), { dateStyle: 'full', timeZone: 'UTC' })}
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">
          {t('pickArrival', { station: startLink.station.name })}
        </legend>
        {startLink.arrivals.length === 0 ? (
          <p>{t('noArrivals')}</p>
        ) : (
          startLink.arrivals.map((a) => {
            const id = `${a.operator}|${a.train_number}|${a.time}`;
            return (
              <label key={id} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="arrival"
                  value={id}
                  checked={chosen === id}
                  onChange={() => setChosen(id)}
                  className="size-5"
                />
                <span>
                  {t('arrivalOption', {
                    time: a.time,
                    train: `${a.category ?? ''} ${a.train_number}`.trim(),
                    from: a.from ?? t('unknown'),
                  })}
                </span>
              </label>
            );
          })
        )}
      </fieldset>

      {plan ? (
        <>
          <p className="text-sm">
            {t('walkEstimate', { minutes: plan.walkMin, distance: Math.round(startLink.distance_m) })}
          </p>
          {plan.endMin === null ? (
            <p role="status">{t('durationUnknown')}</p>
          ) : null}

          <Callout>
            <ol aria-hidden="true" className="flex flex-col gap-2">
              {events.map((event) => (
                <li key={`${event.time}|${event.text}`} className="flex gap-3">
                  <span className="w-14 font-mono font-semibold">{event.time}</span>
                  <span>{event.text}</span>
                </li>
              ))}
            </ol>
            <p className="sr-only">
              {t('timelineText', { events: events.map((e) => `${e.time} ${e.text}`).join('; ') })}
            </p>
          </Callout>

          {state === null && plan.endMin !== null ? (
            <p role="status">{t('noReturnStation')}</p>
          ) : null}
          {state?.kind === 'ok' ? (
            <p role="status">{t('marginOk', { minutes: state.marginMin })}</p>
          ) : null}
          {state?.kind === 'tight' ? (
            <p role="alert" className="font-semibold">
              {t('marginTight', { minutes: state.marginMin })}
            </p>
          ) : null}
          {state?.kind === 'none' ? (
            <p role="alert" className="font-semibold">
              {t('noReturnTrain')}
            </p>
          ) : null}
          {options.length > 1 ? (
            <div>
              <h2 className="font-semibold">{t('laterTrains')}</h2>
              <ul className="text-sm">
                {options.map(({ departure, marginMin }) => (
                  <li key={`${departure.operator}|${departure.train_number}|${departure.time}`}>
                    {t('departureOption', {
                      time: departure.time,
                      train: `${departure.category ?? ''} ${departure.train_number}`.trim(),
                      to: departure.to ?? t('unknown'),
                      minutes: marginMin,
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}

      <p className="text-sm text-text-muted">{t('estimateNotice')}</p>
      <p className="text-sm text-text-muted">{transit.data.data.source}</p>
      <Link
        href={`/trails/${slug}`}
        className="inline-flex min-h-11 items-center underline underline-offset-4"
      >
        {t('backToTrail')}
      </Link>
    </section>
  );
}
