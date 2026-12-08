import { sunTimes, type SunTimes } from '@montaro/geo';

export const TIME_ZONE = 'Europe/Bucharest';
/** The estimated duration plus 20% for breaks. */
export const BREAK_FACTOR = 1.2;
/** A finish less than this long before sunset gets the headlamp warning. */
export const NEAR_SUNSET_MS = 60 * 60_000;

export type DaylightStatus = 'afterSunset' | 'nearSunset' | 'normal' | 'unknown';

export interface Daylight {
  sun: SunTimes;
  /** Departure plus the estimated duration × 1.2; `null` when the duration is unknown. */
  end: Date | null;
  status: DaylightStatus;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `YYYY-MM-DD` of `date` in the Montaro time zone. */
export function isoDay(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Today (`offsetDays` = 0) or a later day, as `YYYY-MM-DD` in the Montaro time zone. */
export function dayFromNow(offsetDays: number, now: Date = new Date()): string {
  const [y, m, d] = isoDay(now).split('-').map(Number) as [number, number, number];
  const shifted = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** The instant of a wall-clock `day` (`YYYY-MM-DD`) and `time` (`HH:MM`) in the Montaro zone. */
export function zonedInstant(day: string, time: string): Date | null {
  const dayParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const timeParts = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dayParts || !timeParts) return null;
  const [y, m, d] = [Number(dayParts[1]), Number(dayParts[2]), Number(dayParts[3])];
  const [hh, mm] = [Number(timeParts[1]), Number(timeParts[2])];
  const asUtc = Date.UTC(y, m - 1, d, hh, mm);
  if (Number.isNaN(asUtc)) return null;
  // The zone's offset at that moment: how far its wall clock is ahead of UTC.
  const offsetAt = (ms: number) => {
    const p = new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(new Date(ms));
    const n = (type: string) => Number(p.find((part) => part.type === type)?.value);
    return Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute')) - ms;
  };
  const first = asUtc - offsetAt(asUtc);
  return new Date(asUtc - offsetAt(first));
}

/**
 * Compares the estimated finish with sunset. A missing duration, location or sunset gives
 * `unknown`: nothing is guessed.
 */
export function assessDaylight(input: {
  day: string;
  time: string;
  lat: number | null;
  lon: number | null;
  durationS: number | null;
}): Daylight | null {
  const { day, time, lat, lon, durationS } = input;
  const start = zonedInstant(day, time);
  if (!start || lat === null || lon === null) return null;
  const noon = zonedInstant(day, '12:00');
  if (!noon) return null;
  const sun = sunTimes(noon, lat, lon, TIME_ZONE);
  const end =
    durationS === null ? null : new Date(start.getTime() + durationS * BREAK_FACTOR * 1000);
  let status: DaylightStatus = 'unknown';
  if (end && sun.sunset) {
    const margin = sun.sunset.getTime() - end.getTime();
    status = margin < 0 ? 'afterSunset' : margin < NEAR_SUNSET_MS ? 'nearSunset' : 'normal';
  }
  return { sun, end, status };
}
