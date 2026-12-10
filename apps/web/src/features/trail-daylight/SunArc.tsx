'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { TIME_ZONE } from './daylight';

const WIDTH = 240;
const HORIZON_Y = 84;
const CENTER_X = 120;
const RADIUS_X = 100;
const RADIUS_Y = 66;

/** Point of the arc at `fraction` (0 = sunrise, 1 = sunset) of the day. */
function pointAt(fraction: number): { x: number; y: number } {
  return {
    x: CENTER_X - RADIUS_X * Math.cos(Math.PI * fraction),
    y: HORIZON_Y - RADIUS_Y * Math.sin(Math.PI * fraction),
  };
}

export interface SunArcProps {
  sunrise: Date | null;
  sunset: Date | null;
  /** The selected day (`YYYY-MM-DD`), to mark the current time only when it is today. */
  day: string;
  /** Today as `YYYY-MM-DD`; `null` until the client knows it. */
  today: string | null;
}

/** The sun's path from sunrise to sunset, with the current time marked when the day is today. */
export function SunArc({ sunrise, sunset, day, today }: SunArcProps) {
  const t = useTranslations('daylight');
  const format = useFormatter();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const time = (date: Date) =>
    format.dateTime(date, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: TIME_ZONE,
    });

  if (!sunrise || !sunset || sunset.getTime() <= sunrise.getTime()) {
    return <p className="text-sm text-text-muted">{t('arc.unknown')}</p>;
  }

  const start = pointAt(0);
  const end = pointAt(1);
  const isToday = today !== null && day === today && now !== null;
  const span = sunset.getTime() - sunrise.getTime();
  const fraction = isToday ? (now.getTime() - sunrise.getTime()) / span : null;
  const daytime = fraction !== null && fraction >= 0 && fraction <= 1;
  const marker = daytime ? pointAt(fraction) : null;
  const phase =
    fraction === null ? null : fraction < 0 ? 'beforeSunrise' : fraction > 1 ? 'afterSunset' : 'day';
  const label = [
    t('arc.label', { sunrise: time(sunrise), sunset: time(sunset) }),
    phase && now ? t(`arc.${phase}`, { now: time(now) }) : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <figure className="flex flex-col gap-1">
      <svg
        viewBox={`0 0 ${WIDTH} 100`}
        role="img"
        aria-label={label}
        className="h-auto w-full max-w-sm"
      >
        <path
          d={`M ${start.x} ${start.y} A ${RADIUS_X} ${RADIUS_Y} 0 0 1 ${end.x} ${end.y}`}
          fill="none"
          stroke="#B86E00"
          strokeWidth="2"
          strokeDasharray="4 4"
        />
        {daytime && marker ? (
          <path
            d={`M ${start.x} ${start.y} A ${RADIUS_X} ${RADIUS_Y} 0 0 1 ${marker.x} ${marker.y}`}
            fill="none"
            stroke="#F5A623"
            strokeWidth="4"
            strokeLinecap="round"
          />
        ) : null}
        <line
          x1="8"
          y1={HORIZON_Y}
          x2={WIDTH - 8}
          y2={HORIZON_Y}
          stroke="currentColor"
          strokeOpacity="0.5"
          strokeWidth="1.5"
        />
        <circle cx={start.x} cy={start.y} r="3.5" fill="#F5A623" stroke="#B86E00" />
        <circle cx={end.x} cy={end.y} r="3.5" fill="#F5A623" stroke="#B86E00" />
        {marker ? (
          <g>
            <circle cx={marker.x} cy={marker.y} r="9" fill="#F5A623" stroke="#B86E00" strokeWidth="2" />
            <circle cx={marker.x} cy={marker.y} r="3" fill="#FFF3D1" />
          </g>
        ) : null}
      </svg>
      <figcaption className="flex justify-between text-sm">
        <span>
          <span className="text-text-muted">{t('sunrise')}</span> {time(sunrise)}
        </span>
        {phase && now ? (
          <span className="font-medium">
            {t(`arc.${phase}`, { now: time(now) })}
          </span>
        ) : null}
        <span>
          <span className="text-text-muted">{t('sunset')}</span> {time(sunset)}
        </span>
      </figcaption>
    </figure>
  );
}
