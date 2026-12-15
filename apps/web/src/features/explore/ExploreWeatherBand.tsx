'use client';

import { UnknownValue } from '@montaro/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';

import { ApiError } from '@/lib/api';

import { useMap } from '../map';
import { fetchPointWeather, pointWeatherKey, type PointDay } from '../trail-weather/api';
import { TemperatureBadge } from '../trail-weather/temperature-scale';
import { ForecastError } from '../trail-weather/TrailWeatherPanel';
import { WeatherIcon } from '../trail-weather/WeatherIcon';
import { describeCode } from '../trail-weather/wmo';
import { useMediaQuery } from './useMediaQuery';

/** How long the map must stand still before the forecast of its centre is asked for. */
export const SETTLE_MS = 700;

/** Texts that have no key in the shared dictionary yet. */
const LOCAL_TEXT = {
  ro: {
    outside: 'Prognoza e disponibilă doar pentru România. Mută harta peste țară.',
  },
  en: {
    outside: 'The forecast is only available for Romania. Move the map over the country.',
  },
} as const;

interface Center {
  lat: number;
  lon: number;
}

/** The centre of the map, updated only after the map stops moving (not at every pixel). */
function useSettledCenter(): Center | null {
  const { map } = useMap();
  const [center, setCenter] = useState<Center | null>(null);
  useEffect(() => {
    if (!map) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      // `wrap()` keeps the longitude in -180..180 when the world is panned around.
      const { lat, lng } = map.getCenter().wrap();
      setCenter({ lat, lon: lng });
    };
    const onMoveEnd = () => {
      clearTimeout(timer);
      timer = setTimeout(read, SETTLE_MS);
    };
    onMoveEnd();
    map.on('moveend', onMoveEnd);
    return () => {
      clearTimeout(timer);
      map.off('moveend', onMoveEnd);
    };
  }, [map]);
  return center;
}

/**
 * A collapsible band at the bottom of `/explore` with the 7-day forecast for the point in the
 * centre of the map (#1039): icon, maximum and minimum, per day. Closed by default on a phone.
 * Nothing is invented: a missing value reads "unknown" and a failure is shown as an error.
 */
/** `hidden`: the band steps aside (e.g. while a trail preview card is open) and comes back as it was. */
export function ExploreWeatherBand({ hidden = false }: { hidden?: boolean } = {}) {
  const t = useTranslations('trail-weather');
  const locale = useLocale();
  const text = LOCAL_TEXT[locale === 'ro' ? 'ro' : 'en'];
  const format = useFormatter();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? isDesktop;
  const center = useSettledCenter();

  const query = useQuery({
    queryKey: center ? pointWeatherKey(center.lat, center.lon) : ['point-weather', 'none'],
    queryFn: ({ signal }) => fetchPointWeather(center?.lat ?? 0, center?.lon ?? 0, signal),
    enabled: open && center !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });

  const unknown = <UnknownValue label={t('unknown')} />;
  const data = query.data;
  const number = (value: number) => format.number(value, { maximumFractionDigits: 0 });

  if (hidden) return null;

  return (
    <section
      aria-labelledby="explore-weather-title"
      className="absolute inset-x-2 bottom-[calc(65px_+_env(safe-area-inset-bottom))] z-10 mx-auto max-w-2xl rounded-control bg-surface text-text shadow-raised md:bottom-3"
    >
      <h2 id="explore-weather-title" className="m-0 text-base font-semibold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="explore-weather-body"
          onClick={() => setChoice(!open)}
          className="mt-press flex min-h-11 w-full items-center justify-between gap-2 rounded-control px-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
        >
          <span>
            {t('week.title')}
            {open && data ? (
              <span className="font-normal text-text-muted">
                {' · '}
                {data.place ? data.place.name : t('unknown')}
              </span>
            ) : null}
          </span>
          <span aria-hidden="true">{open ? '▾' : '▴'}</span>
        </button>
      </h2>
      {open ? (
        <div id="explore-weather-body" className="px-3 pb-3">
          {query.isError && query.error instanceof ApiError && query.error.code === 'point_outside_romania' ? (
            <p role="alert">{text.outside}</p>
          ) : query.isError ? (
            <ForecastError error={query.error} onRetry={() => void query.refetch()} />
          ) : !data ? (
            <p role="status" className="text-text-muted">
              {t('week.loading')}
            </p>
          ) : (
            <>
              {data.stale ? <p className="mb-2 text-sm">{t('stale')}</p> : null}
              <ul
                aria-label={t('week.title')}
                className="m-0 flex list-none gap-2 overflow-x-auto p-0 pb-1"
              >
                {data.days.map((day) => (
                  <DayCell key={day.date} day={day} number={number} unknown={unknown} />
                ))}
              </ul>
              <p className="mt-2 text-xs text-text-muted">
                {data.provider.attribution}{' '}
                <a href={data.provider.url} rel="noreferrer" className="underline">
                  {t('attributionLink', { provider: data.provider.name })}
                </a>
              </p>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

function DayCell({
  day,
  number,
  unknown,
}: {
  day: PointDay;
  number: (value: number) => string;
  unknown: ReactNode;
}) {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  const at = new Date(`${day.date}T12:00:00Z`);
  const label = format.dateTime(at, { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
  const code = describeCode(day.weather_code);
  const temperature = (value: number | null, title: string) =>
    value === null ? (
      unknown
    ) : (
      <span title={title}>
        <TemperatureBadge celsius={value} fallback={unknown}>
          {t('valueTemperature', { value: number(value) })}
        </TemperatureBadge>
      </span>
    );
  return (
    <li
      data-date={day.date}
      className="flex min-w-[4.5rem] flex-1 flex-col items-center gap-1 rounded-md border border-border p-2 text-sm"
    >
      <span className="font-medium">{label}</span>
      {code ? (
        <>
          <WeatherIcon kind={code.icon} size={32} />
          <span className="sr-only">{t(`codes.${code.key}`)}</span>
        </>
      ) : (
        unknown
      )}
      {temperature(day.temperature_max_c, t('temperatureMax'))}
      {temperature(day.temperature_min_c, t('temperatureMin'))}
    </li>
  );
}
