'use client';

import { UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';

import { fetchWeek, type WeekDay, type WeekFlag, weekKey } from '../trail-weather/api';
import { TemperatureBadge } from '../trail-weather/temperature-scale';
import { ForecastError } from '../trail-weather/TrailWeatherPanel';
import { WeatherIcon } from '../trail-weather/WeatherIcon';
import { describeCode } from '../trail-weather/wmo';

const FLAG_ICONS: Record<WeekFlag, string> = {
  precipitation: '🌧',
  wind: '💨',
  thunderstorm: '⛈',
  freezing: '❄',
};

/**
 * The 7-day forecast of one trail in its card on the map (#1401), at its highest point (or the
 * start). Days stay in calendar order: none is called good or safe. A missing value reads
 * "unknown" and a failure is shown as an error. The trail page reuses the same query.
 */
export function TrailForecast({ slug }: { slug: string }) {
  const t = useTranslations('trail-weather');
  const query = useQuery({
    queryKey: weekKey(slug),
    queryFn: ({ signal }) => fetchWeek(slug, signal),
    enabled: slug !== '',
    staleTime: 5 * 60_000,
    retry: false,
  });
  const data = query.data;
  const point = data?.days[0]?.point;

  return (
    <section
      aria-labelledby="trail-forecast-title"
      className="flex flex-col gap-1.5 border-t border-border pt-2"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id="trail-forecast-title" className="text-sm font-semibold">
          {t('week.title')}
          {point ? (
            <span className="font-normal text-text-muted">
              {' · '}
              {point === 'start' ? t('week.pointStart') : t('week.pointHighest')}
            </span>
          ) : null}
        </h3>
        {data ? (
          <a
            href={data.provider.url}
            rel="noreferrer"
            title={data.provider.attribution}
            className="text-xs text-text-muted underline"
          >
            {t('attributionLink', { provider: data.provider.name })}
          </a>
        ) : null}
      </div>
      {data ? (
        <>
          {data.stale ? <p className="text-sm">{t('stale')}</p> : null}
          <ul
            aria-label={t('week.title')}
            className="relative m-0 flex shrink-0 list-none gap-1.5 overflow-x-auto p-0"
          >
            {data.days.map((day) => (
              <DayCell key={day.date} day={day} />
            ))}
          </ul>
        </>
      ) : query.isError ? (
        <ForecastError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        // As tall as the days, so the card does not jump when they arrive.
        <div role="status" className="h-[118px] animate-pulse rounded-md bg-surface-muted">
          <span className="sr-only">{t('week.loading')}</span>
        </div>
      )}
    </section>
  );
}

function DayCell({ day }: { day: WeekDay }) {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  const unknown = <UnknownValue label={t('unknown')} />;
  const label = format.dateTime(new Date(`${day.date}T12:00:00Z`), {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const code = describeCode(day.weather_code ?? null);
  const temperature = (value: number | null, title: string) =>
    value === null ? (
      unknown
    ) : (
      <span title={title}>
        <TemperatureBadge celsius={value} fallback={unknown}>
          {t('valueTemperature', { value: format.number(Math.round(value) || 0) })}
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
        <span title={t(`codes.${code.key}`)}>
          <WeatherIcon kind={code.icon} size={32} />
          <span className="sr-only">{t(`codes.${code.key}`)}</span>
        </span>
      ) : (
        <span className="flex h-8 items-center text-text-muted">
          <span aria-hidden="true">—</span>
          <span className="sr-only">{t('unknown')}</span>
        </span>
      )}
      {temperature(day.temperature_max_c, t('temperatureMax'))}
      {temperature(day.temperature_min_c, t('temperatureMin'))}
      <span className="flex min-h-4 gap-0.5">
        {day.flags.map((flag) => (
          <span key={flag} title={t(`week.signals.${flag}`)}>
            <span aria-hidden="true">{FLAG_ICONS[flag]}</span>
            <span className="sr-only">{t(`week.signals.${flag}`)}</span>
          </span>
        ))}
      </span>
    </li>
  );
}
