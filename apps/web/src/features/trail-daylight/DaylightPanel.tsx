'use client';

import { Callout, Input } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useState } from 'react';

import { assessDaylight, dayFromNow, TIME_ZONE } from './daylight';
import { SunArc } from './SunArc';

export interface DaylightPanelProps {
  /** Days from today for the initial date: 1 in the planner, 0 on the trail page. */
  defaultOffsetDays: number;
  lat: number | null;
  lon: number | null;
  /** Estimated duration in seconds; `null` when unknown. */
  durationS: number | null;
}

/** Sunrise, sunset and civil dusk, the estimated finish and the warnings that follow from them. */
export function DaylightPanel({ defaultOffsetDays, lat, lon, durationS }: DaylightPanelProps) {
  const t = useTranslations('daylight');
  const format = useFormatter();
  const headingId = useId();
  const [day, setDay] = useState(() => dayFromNow(defaultOffsetDays));
  const [time, setTime] = useState('08:00');
  // Today is known only on the client, so the current time is not marked in the server HTML.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(dayFromNow(0)), []);

  const daylight = useMemo(
    () => assessDaylight({ day, time, lat, lon, durationS }),
    [day, time, lat, lon, durationS],
  );
  const show = (date: Date | null | undefined) =>
    date
      ? format.dateTime(date, {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: TIME_ZONE,
        })
      : t('unknown');

  const finalText = show(daylight?.end);
  const sunsetText = show(daylight?.sun.sunset);

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('title')}
      </h2>
      <div className="grid grid-cols-2 gap-3">
        <Input
          type="date"
          label={t('date')}
          value={day}
          onChange={(event) => setDay(event.target.value)}
          className="min-h-11"
        />
        <Input
          type="time"
          label={t('departure')}
          value={time}
          onChange={(event) => setTime(event.target.value)}
          className="min-h-11"
        />
      </div>
      <SunArc
        sunrise={daylight?.sun.sunrise ?? null}
        sunset={daylight?.sun.sunset ?? null}
        day={day}
        today={today}
      />
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
        <dt className="text-text-muted">{t('sunrise')}</dt>
        <dd>{show(daylight?.sun.sunrise)}</dd>
        <dt className="text-text-muted">{t('sunset')}</dt>
        <dd>{sunsetText}</dd>
        <dt className="text-text-muted">{t('civilDusk')}</dt>
        <dd>{show(daylight?.sun.civilDusk)}</dd>
        <dt className="text-text-muted">{t('estimatedEnd')}</dt>
        <dd>
          {finalText} <span className="text-text-muted">({t('breaksNote')})</span>
        </dd>
      </dl>
      {daylight?.end === null || daylight === null ? (
        <Callout variant="info" title={t('noEstimate')} />
      ) : daylight.status === 'afterSunset' ? (
        <Callout
          variant="critical"
          title={t('afterSunset', { final: finalText, sunset: sunsetText })}
        />
      ) : daylight.status === 'nearSunset' ? (
        <Callout variant="warning" title={t('nearSunset')} />
      ) : null}
    </section>
  );
}
