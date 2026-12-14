'use client';

import { UnknownValue } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { ApiError } from '@/lib/api';

import { TemperatureBadge } from './temperature-scale';
import { fetchWeek, type WeekDay, type WeekFlag, weekKey } from './api';

const FLAG_ICONS: Record<WeekFlag, string> = {
  precipitation: '🌧',
  wind: '💨',
  thunderstorm: '⛈',
  freezing: '❄',
};

/**
 * Seven days of forecast signals at the highest point (or the start). Days stay in calendar
 * order: nothing is ranked and no day is called good or safe.
 */
export function WeekOverview({
  slug,
  selected,
  onSelect,
}: {
  slug: string;
  /** The day shown in the weather section below, `YYYY-MM-DD`. */
  selected: string;
  onSelect: (date: string) => void;
}) {
  const t = useTranslations('trail-weather');
  const query = useQuery({
    queryKey: weekKey(slug),
    queryFn: ({ signal }) => fetchWeek(slug, signal),
    retry: false,
  });
  const error = query.error;
  // 404 and 410 are shown by the trail page itself; the overview stays out of the way.
  if (error instanceof ApiError && (error.status === 404 || error.status === 410)) return null;

  const days = query.data?.days ?? [];
  const pointKind = days[0]?.point ?? null;

  return (
    <section aria-labelledby="week-overview-title" className="flex flex-col gap-2">
      <h3 id="week-overview-title" className="text-lg font-semibold">
        {t('week.title')}
      </h3>
      {query.isPending ? (
        <p role="status" className="text-text-muted">
          {t('week.loading')}
        </p>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p>
            {error instanceof ApiError && error.code === 'provider_not_configured'
              ? t('week.errorNotConfigured')
              : t('week.error')}
          </p>
          {error instanceof ApiError && error.code === 'provider_not_configured' ? null : (
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="min-h-11 min-w-11 rounded-md border border-border px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {t('week.retry')}
            </button>
          )}
        </div>
      ) : (
        <div
          role="region"
          aria-label={t('week.title')}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- keyboard users must be able to scroll the table
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <table className="w-full min-w-max border-collapse text-left text-sm">
            <caption className="pb-1 text-left text-text-muted">
              {t('week.caption', {
                point: pointKind === 'start' ? t('week.pointStart') : t('week.pointHighest'),
              })}
            </caption>
            <thead>
              <tr className="border-b border-border-strong">
                <th scope="col" className="py-1 pr-3">
                  {t('week.colDay')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('week.colTemperature')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('week.colPrecipitation')}
                </th>
                <th scope="col" className="py-1 pr-3">
                  {t('week.colGusts')}
                </th>
                <th scope="col" className="py-1">
                  {t('week.colSignals')}
                </th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <DayRow
                  key={day.date}
                  day={day}
                  selected={day.date === selected}
                  onSelect={onSelect}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function DayRow({
  day,
  selected,
  onSelect,
}: {
  day: WeekDay;
  selected: boolean;
  onSelect: (date: string) => void;
}) {
  const t = useTranslations('trail-weather');
  const format = useFormatter();
  const unknown = <UnknownValue label={t('unknown')} />;
  const number = (value: number, digits = 0) =>
    format.number(value, { maximumFractionDigits: digits });
  const at = new Date(`${day.date}T12:00:00Z`);
  const short = format.dateTime(at, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const full = format.dateTime(at, { dateStyle: 'full', timeZone: 'UTC' });
  const temperature: ReactNode =
    day.temperature_min_c === null || day.temperature_max_c === null
      ? unknown
      : t('week.temperatureRange', {
          min: number(day.temperature_min_c, 1),
          max: number(day.temperature_max_c, 1),
        });
  const temperatureNode: ReactNode =
    day.temperature_min_c === null || day.temperature_max_c === null ? (
      unknown
    ) : (
      // The badge takes the colour of the day's maximum.
      <TemperatureBadge celsius={day.temperature_max_c} fallback={unknown}>
        {temperature}
      </TemperatureBadge>
    );
  return (
    <tr className="border-b border-border" data-date={day.date}>
      <th scope="row" className="py-1 pr-3 font-medium">
        <button
          type="button"
          aria-pressed={selected}
          aria-label={t('week.selectDay', { date: full })}
          onClick={() => onSelect(day.date)}
          className="min-h-11 min-w-11 rounded-md border border-border px-3 font-medium aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {short}
        </button>
      </th>
      <td className="py-1 pr-3">{temperatureNode}</td>
      <td className="py-1 pr-3">
        {day.precipitation_sum_mm === null
          ? unknown
          : t('valuePrecipitation', { value: number(day.precipitation_sum_mm, 1) })}
      </td>
      <td className="py-1 pr-3">
        {day.wind_gusts_max_kmh === null
          ? unknown
          : t('valueGusts', { value: number(day.wind_gusts_max_kmh) })}
      </td>
      <td className="py-1">
        {day.flags.length === 0 ? (
          <span className="text-text-muted">{t('week.noSignals')}</span>
        ) : (
          <ul aria-label={t('week.signalsLabel')} className="flex flex-col gap-1">
            {day.flags.map((flag) => (
              <li key={flag} data-flag={flag} className="list-none">
                <span aria-hidden="true">{FLAG_ICONS[flag]} </span>
                {t(`week.signals.${flag}`)}
              </li>
            ))}
          </ul>
        )}
      </td>
    </tr>
  );
}
