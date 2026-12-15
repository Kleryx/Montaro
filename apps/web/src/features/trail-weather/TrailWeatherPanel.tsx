'use client';

import { Callout, UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';

import { ApiError } from '@/lib/api';

import { fetchWeather, type TrailWeather, type WeatherPoint, weatherKey } from './api';
import { MountainRisks } from './MountainRisks';
import { chartHours, WeatherChart } from './WeatherChart';
import { WeekOverview } from './WeekOverview';
import { forecastDays, formatHourMinute, TIME_ZONE } from './time';
import { describeCode } from './wmo';
import { WeatherIcon } from './WeatherIcon';
import { TemperatureBadge, TemperatureLegend } from './temperature-scale';

/** The forecast of a trail: day selector, a card per point, hourly chart and table. */
export function TrailWeatherPanel({
  slug,
  maxEleM = null,
}: {
  slug: string;
  /** The highest elevation of the trail, for the freezing level; `null` when unknown. */
  maxEleM?: number | null;
}) {
  const t = useTranslations('trail-weather');
  const days = useMemo(() => forecastDays(), []);
  const [date, setDate] = useState<string>(days[0] ?? '');
  const query = useQuery({
    queryKey: weatherKey(slug, date),
    queryFn: ({ signal }) => fetchWeather(slug, date, signal),
    retry: false,
  });

  const error = query.error;
  // 404 and 410 are shown by the trail page itself; the section stays out of the way.
  if (error instanceof ApiError && (error.status === 404 || error.status === 410)) return null;

  return (
    <section aria-labelledby="trail-weather-title" className="flex flex-col gap-3">
      <h2 id="trail-weather-title" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <WeekOverview slug={slug} selected={date} onSelect={setDate} />
      <DaySelector days={days} selected={date} onSelect={setDate} />
      {query.isPending ? (
        <p role="status" className="text-text-muted">
          {t('loading')}
        </p>
      ) : error ? (
        <ForecastError error={error} onRetry={() => void query.refetch()} />
      ) : query.data ? (
        <Forecast weather={query.data} maxEleM={maxEleM} />
      ) : null}
      <p className="text-sm text-text-muted">{t('uncertainty')}</p>
    </section>
  );
}

function DaySelector({
  days,
  selected,
  onSelect,
}: {
  days: string[];
  selected: string;
  onSelect: (date: string) => void;
}) {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  return (
    <div role="group" aria-label={t('daySelectorLabel')} className="flex flex-wrap gap-2">
      {days.map((day, index) => {
        const label =
          index === 0
            ? t('today')
            : format.dateTime(new Date(`${day}T12:00:00Z`), {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                timeZone: 'UTC',
              });
        const full = format.dateTime(new Date(`${day}T12:00:00Z`), {
          dateStyle: 'full',
          timeZone: 'UTC',
        });
        return (
          <button
            key={day}
            type="button"
            aria-pressed={day === selected}
            aria-label={index === 0 ? `${label}, ${full}` : full}
            data-date={day}
            onClick={() => onSelect(day)}
            className="min-h-11 min-w-11 rounded-md border border-border px-3 font-medium aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function ForecastError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  let message: string;
  let retryable = true;
  if (error instanceof ApiError) {
    if (error.code === 'provider_not_configured') {
      message = t('errorNotConfigured');
      retryable = false;
    } else if (error.code === 'provider_quota_exceeded') {
      const seconds = error.details.retry_after_s;
      message =
        typeof seconds === 'number' && Number.isFinite(seconds)
          ? t('errorQuota', {
              time: format.dateTime(new Date(Date.now() + seconds * 1000), {
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23',
                timeZone: TIME_ZONE,
              }),
            })
          : t('errorQuotaNoTime');
      retryable = false;
    } else if (error.code === 'network_error') {
      message = t('errorOffline');
    } else if (error.code === 'provider_unavailable') {
      message = t('errorUnavailable');
    } else if (error.code === 'date_out_of_range') {
      message = t('errorOutOfRange');
      retryable = false;
    } else {
      message = t('errorGeneric');
    }
  } else {
    message = t('errorGeneric');
  }
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p>{message}</p>
      {retryable ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 min-w-11 rounded-md border border-border px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {t('retry')}
        </button>
      ) : null}
    </div>
  );
}

function Forecast({ weather, maxEleM }: { weather: TrailWeather; maxEleM: number | null }) {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  const dateTime = (iso: string): string => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return t('unknown');
    return format.dateTime(date, { dateStyle: 'medium', timeStyle: 'short', timeZone: TIME_ZONE });
  };
  const [selectedKind, setSelectedKind] = useState<WeatherPoint['kind'] | null>(null);
  const selected =
    weather.points.find((point) => point.kind === selectedKind) ?? weather.points[0] ?? null;

  return (
    <div className="flex flex-col gap-4">
      {weather.stale ? (
        <Callout variant="warning" title={t('staleTitle')}>
          {t('stale')}
        </Callout>
      ) : null}
      <ul
        aria-label={t('pointsLabel')}
        className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]"
      >
        {weather.points.map((point) => (
          <PointCard key={point.kind} point={point} />
        ))}
      </ul>
      <TemperatureLegend
        label={t('temperatureScale')}
        from={t('valueTemperature', { value: '≤ -10' })}
        to={t('valueTemperature', { value: '≥ 30' })}
      />
      <MountainRisks weather={weather} maxEleM={maxEleM} />
      {selected ? (
        <PointDetail points={weather.points} selected={selected} onSelect={setSelectedKind} />
      ) : null}
      <div className="flex flex-col gap-1 text-sm text-text-muted">
        <p>
          {t('source', {
            provider: weather.provider.name,
            generated: weather.generated_at ? dateTime(weather.generated_at) : t('unknown'),
          })}
        </p>
        {/* Each provider whose values are shown keeps its own attribution and link. */}
        {(weather.provider.sources ?? [weather.provider]).map((source) => (
          <p key={source.id}>
            {source.attribution}{' '}
            <a href={source.url} rel="noreferrer" className="underline">
              {t('attributionLink', { provider: source.name })}
            </a>
          </p>
        ))}
      </div>
    </div>
  );
}

function usePointLabel() {
  const t = useTranslations('trail-weather');
  return (point: WeatherPoint): string => {
    const kind =
      point.kind === 'start'
        ? t('pointStart')
        : point.kind === 'highest'
          ? t('pointHighest')
          : t('pointEnd');
    return point.name ? `${kind}: ${point.name}` : kind;
  };
}

function useValueFormatters() {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  const unknown = <UnknownValue label={t('unknown')} />;
  const number = (value: number, digits = 1) =>
    format.number(value, { maximumFractionDigits: digits });
  return {
    unknown,
    number,
    temperature: (v: number | null): ReactNode => (
      <TemperatureBadge celsius={v} fallback={unknown}>
        {v === null ? null : t('valueTemperature', { value: number(v) })}
      </TemperatureBadge>
    ),
    precipitation: (v: number | null): ReactNode =>
      v === null ? unknown : t('valuePrecipitation', { value: number(v) }),
    gusts: (v: number | null): ReactNode =>
      v === null ? unknown : t('valueGusts', { value: number(v, 0) }),
    meters: (v: number | null): ReactNode =>
      v === null ? unknown : t('valueMeters', { value: number(v, 0) }),
  };
}

function PointCard({ point }: { point: WeatherPoint }) {
  const t = useTranslations('trail-weather');
  const label = usePointLabel();
  const v = useValueFormatters();
  const noon = point.hourly.find((hour) => formatHourMinute(hour.time) === '12:00');
  const code = describeCode(noon?.weather_code ?? null);
  return (
    <li className="list-none">
      <article className="flex h-full min-w-0 flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-text">
        <h3 className="text-base font-semibold">{label(point)}</h3>
        <p className="text-sm text-text-muted">
          {t('elevationLabel')}: {v.meters(point.ele_m)}
        </p>
        {/* Without a forecast for noon the line is left out, not filled with "unknown". */}
        {code ? (
          <p className="flex items-center gap-2">
            <WeatherIcon kind={code.icon} size={40} className="shrink-0" />
            <span>
              <span className="text-sm text-text-muted">{t('conditionsAtNoon')}: </span>
              {t(`codes.${code.key}`)}
            </span>
          </p>
        ) : null}
        <dl className="flex flex-col divide-y divide-border text-sm">
          <Stat label={t('temperatureMin')}>{v.temperature(point.daily.temperature_min_c)}</Stat>
          <Stat label={t('temperatureMax')}>{v.temperature(point.daily.temperature_max_c)}</Stat>
          <Stat label={t('precipitation')}>
            {v.precipitation(point.daily.precipitation_sum_mm)}
          </Stat>
          <Stat label={t('gusts')}>{v.gusts(point.daily.wind_gusts_max_kmh)}</Stat>
          <Stat label={t('freezingLevel')}>{v.meters(point.freezing_level_m)}</Stat>
        </dl>
      </article>
    </li>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    // One row per value, the label left and the value right, so long labels never overlap.
    <div className="flex min-w-0 items-baseline justify-between gap-3 py-1.5">
      <dt className="min-w-0 text-text-muted [overflow-wrap:anywhere]">{label}</dt>
      <dd className="shrink-0 text-right font-medium">{children}</dd>
    </div>
  );
}

function PointDetail({
  points,
  selected,
  onSelect,
}: {
  points: WeatherPoint[];
  selected: WeatherPoint;
  onSelect: (kind: WeatherPoint['kind']) => void;
}) {
  const t = useTranslations('trail-weather');
  const label = usePointLabel();
  const v = useValueFormatters();
  const hours = useMemo(() => chartHours(selected.hourly), [selected]);
  const name = label(selected);
  return (
    <div className="flex flex-col gap-3">
      {points.length > 1 ? (
        <div role="group" aria-label={t('chartPointLabel')} className="flex flex-wrap gap-2">
          {points.map((point) => (
            <button
              key={point.kind}
              type="button"
              aria-pressed={point.kind === selected.kind}
              onClick={() => onSelect(point.kind)}
              className="min-h-11 min-w-11 rounded-md border border-border px-3 font-medium aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {label(point)}
            </button>
          ))}
        </div>
      ) : null}
      <WeatherChart hours={hours} pointLabel={name} formatNumber={(value) => v.number(value)} />
      {hours.length > 0 ? (
        <div
          role="region"
          aria-label={t('tableCaption', { point: name })}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- keyboard users must be able to scroll the table
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <table className="w-full min-w-max border-collapse text-left text-sm">
            <caption className="pb-1 text-left text-text-muted">
              {t('tableCaption', { point: name })}
            </caption>
            <thead>
              <tr className="border-b border-border-strong">
                <th scope="col" className="py-1 pr-3">
                  {t('colTime')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('colTemperature')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('colApparent')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('colPrecipitation')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('colProbability')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('colWind')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('colGusts')}
                </th>
                <th scope="col" className="py-1">
                  {t('colCondition')}
                </th>
              </tr>
            </thead>
            <tbody>
              {hours.map((hour) => {
                const code = describeCode(hour.weather_code);
                return (
                  <tr key={hour.time} className="border-b border-border">
                    <th scope="row" className="py-1 pr-3 font-medium">
                      {formatHourMinute(hour.time) ?? v.unknown}
                    </th>
                    <td className="py-1 pr-3">{v.temperature(hour.temperature_c)}</td>
                    <td className="py-1 pr-3">{v.temperature(hour.apparent_temperature_c)}</td>
                    <td className="py-1 pr-3">{v.precipitation(hour.precipitation_mm)}</td>
                    <td className="py-1 pr-3">
                      {hour.precipitation_probability_pct === null
                        ? v.unknown
                        : t('valueProbability', {
                            value: v.number(hour.precipitation_probability_pct, 0),
                          })}
                    </td>
                    <td className="py-1 pr-3">{v.gusts(hour.wind_speed_kmh)}</td>
                    <td className="py-1 pr-3">{v.gusts(hour.wind_gusts_kmh)}</td>
                    <td className="py-1">
                      {code ? (
                        <span className="inline-flex items-center gap-1.5">
                          <WeatherIcon kind={code.icon} size={24} className="shrink-0" />
                          {t(`codes.${code.key}`)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <WeatherIcon kind="unknown" size={24} className="shrink-0" />
                          {v.unknown}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
