export const TIME_ZONE = 'Europe/Bucharest';

/** Today's date in Romania as `YYYY-MM-DD`. */
export function todayInRomania(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** `YYYY-MM-DD` plus `days` calendar days (no time zone involved). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days)).toISOString().slice(0, 10);
}

/** Today and the next six days. */
export function forecastDays(now: Date = new Date()): string[] {
  const today = todayInRomania(now);
  return Array.from({ length: 7 }, (_, index) => addDays(today, index));
}

const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/;

/** Hour (0-23) and minute of an ISO time in Romanian local time; `null` if unreadable. */
export function localHourMinute(time: string): { hour: number; minute: number } | null {
  if (HAS_OFFSET.test(time)) {
    const date = new Date(time);
    if (Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    return { hour: get('hour'), minute: get('minute') };
  }
  const match = /T(\d{2}):(\d{2})/.exec(time);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function formatHourMinute(time: string): string | null {
  const parsed = localHourMinute(time);
  if (!parsed) return null;
  return `${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')}`;
}

export const CHART_FIRST_HOUR = 6;
export const CHART_LAST_HOUR = 21;
