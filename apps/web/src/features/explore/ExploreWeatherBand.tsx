'use client';

import { UnknownValue } from '@montaro/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';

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
    minimize: 'Minimizează prognoza',
    expand: 'Extinde prognoza',
  },
  en: {
    outside: 'The forecast is only available for Romania. Move the map over the country.',
    minimize: 'Minimize the forecast',
    expand: 'Expand the forecast',
  },
} as const;

/** Where the open/minimized choice is kept in this browser (logged out, and as a copy when logged in). */
const OPEN_KEY = 'montaro.explore.weatherOpen';
const preferenceSchema = z.object({ open: z.boolean().nullable() });

function readOpen(): boolean | null {
  try {
    const raw = window.localStorage.getItem(OPEN_KEY);
    return raw === 'open' ? true : raw === 'closed' ? false : null;
  } catch {
    return null;
  }
}

function writeOpen(open: boolean): void {
  try {
    window.localStorage.setItem(OPEN_KEY, open ? 'open' : 'closed');
  } catch {
    // Not persisted; the choice still applies to this visit.
  }
}

/**
 * The open/minimized choice of the band: in this browser when logged out, on the account (with a
 * browser copy) when logged in. `null` means never chosen, so the screen size decides.
 */
function useOpenChoice(): [boolean | null, (open: boolean) => void] {
  const [choice, setChoice] = useState<boolean | null>(null);
  const { status } = useSession();
  const loggedIn = status === 'authenticated';
  useEffect(() => {
    setChoice(readOpen());
  }, []);
  useEffect(() => {
    if (!loggedIn) return;
    const controller = new AbortController();
    apiFetch('/api/v1/me/weather-preferences', {
      schema: preferenceSchema,
      signal: controller.signal,
    }).then(
      (saved) => {
        if (saved.open === null) return;
        setChoice(saved.open);
        writeOpen(saved.open);
      },
      () => {
        // The browser copy stays in use.
      },
    );
    return () => controller.abort();
  }, [loggedIn]);
  const update = useCallback(
    (open: boolean) => {
      setChoice(open);
      writeOpen(open);
      if (loggedIn) {
        apiFetch('/api/v1/me/weather-preferences', {
          method: 'PUT',
          body: { open },
          schema: preferenceSchema,
        }).catch(() => {
          // Kept in this browser; the account copy is retried at the next change.
        });
      }
    },
    [loggedIn],
  );
  return [choice, update];
}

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
/**
 * Desktop: the band sits above the bottom row, where the "Report an incident" button (left) and
 * the map attribution with the scale (right) stay visible: 24 px + the 48 px button + a gap.
 */
const BOTTOM_ROW = 24 + 48 + 8;

export function ExploreWeatherBand({
  hidden = false,
  leftInset = 0,
}: { hidden?: boolean; leftInset?: number } = {}) {
  const t = useTranslations('trail-weather');
  const locale = useLocale();
  const text = LOCAL_TEXT[locale === 'ro' ? 'ro' : 'en'];
  const format = useFormatter();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [choice, setChoice] = useOpenChoice();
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
      style={isDesktop ? { left: leftInset + 12, right: 12, bottom: BOTTOM_ROW } : undefined}
      className="absolute inset-x-2 bottom-[calc(65px_+_env(safe-area-inset-bottom))] z-10 mx-auto max-w-2xl rounded-control bg-surface text-text shadow-raised md:bottom-3"
    >
      <div className="flex min-h-11 items-center gap-2 pl-3">
        <h2 id="explore-weather-title" className="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
          {t('week.title')}
          {open && data ? (
            <span className="font-normal text-text-muted">
              {' · '}
              {data.place ? data.place.name : t('unknown')}
            </span>
          ) : null}
        </h2>
        {open && data ? (
          <a
            href={data.provider.url}
            rel="noreferrer"
            title={data.provider.attribution}
            className="min-w-0 shrink truncate text-xs text-text-muted underline"
          >
            {t('attributionLink', { provider: data.provider.name })}
          </a>
        ) : null}
        {/* The toggle sits in the right corner, beside (never over) the provider link (#1267). */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="explore-weather-body"
          aria-label={`${t('week.title')}: ${open ? text.minimize : text.expand}`}
          title={open ? text.minimize : text.expand}
          onClick={() => setChoice(!open)}
          className="mt-press flex h-11 w-11 shrink-0 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={open ? '' : 'rotate-180'}
          >
            <path d="M5 8l5 5 5-5" />
          </svg>
        </button>
      </div>
      {open ? (
        <div id="explore-weather-body" className="px-3 pb-2">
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
                className="m-0 flex list-none gap-1.5 overflow-x-auto p-0"
              >
                {data.days.map((day) => (
                  <DayCell key={day.date} day={day} number={number} unknown={unknown} />
                ))}
              </ul>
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
      className="flex min-w-[4.5rem] flex-1 flex-col items-center gap-0.5 rounded-md border border-border px-1 py-1 text-xs"
    >
      <span className="font-medium">{label}</span>
      {code ? (
        <>
          <WeatherIcon kind={code.icon} size={32} />
          <span className="sr-only">{t(`codes.${code.key}`)}</span>
        </>
      ) : (
        <span className="flex h-8 items-center text-text-muted">
          <span aria-hidden="true">—</span>
          <span className="sr-only">{t('unknown')}</span>
        </span>
      )}
      {temperature(day.temperature_max_c, t('temperatureMax'))}
      {temperature(day.temperature_min_c, t('temperatureMin'))}
    </li>
  );
}
