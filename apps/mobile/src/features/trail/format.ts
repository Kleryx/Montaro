import type { TrailAlert } from './api';

type Translate = (key: string, values?: Record<string, string | number>) => string;
type FormatNumber = (value: number, options?: Intl.NumberFormatOptions) => string;

/** "9,8 km" / "850 m" in the active locale's number format. */
export function formatLength(meters: number, t: Translate, formatNumber: FormatNumber): string {
  if (Math.round(meters) < 1000) {
    return t('stats.meters', { value: formatNumber(Math.round(meters)) });
  }
  const km = meters / 1000;
  const digits = km < 100 ? 1 : 0;
  return t('stats.kilometers', {
    value: formatNumber(km, { minimumFractionDigits: digits, maximumFractionDigits: digits }),
  });
}

/** Whole hours and minutes, rounded to the nearest minute. */
export function splitDuration(seconds: number): { hours: number; minutes: number } {
  const total = Math.round(seconds / 60);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Today in Romania as `YYYY-MM-DD` (the weather contract asks for a date). */
export function todayInRomania(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** True while the alert is in force; an unknown end means it is still valid. */
export function isActive(alert: TrailAlert, now: Date = new Date()): boolean {
  const from = parseDate(alert.valid_from);
  if (from && from.getTime() > now.getTime()) return false;
  const until = parseDate(alert.valid_until);
  return until === null || until.getTime() > now.getTime();
}

const SEVERITY_RANK: Record<TrailAlert['severity'], number> = { critical: 0, warning: 1, info: 2 };

/** Critical first, then warning, then info; newest publication first within a severity. */
export function sortBySeverity(alerts: readonly TrailAlert[]): TrailAlert[] {
  return [...alerts].sort((a, b) => {
    const rank = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (rank !== 0) return rank;
    return (
      (parseDate(b.published_at)?.getTime() ?? 0) - (parseDate(a.published_at)?.getTime() ?? 0)
    );
  });
}

export function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Bounding box `[west, south, east, north]` of the coordinates, or `null` when there are none. */
export function boundsOf(
  parts: readonly (readonly (readonly number[])[])[],
): [number, number, number, number] | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const part of parts) {
    for (const point of part) {
      const lon = point[0];
      const lat = point[1];
      if (lon === undefined || lat === undefined) continue;
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  }
  return Number.isFinite(west) ? [west, south, east, north] : null;
}

/**
 * Elevation columns for the profile: at most `max` of them, each the mean of the known samples
 * it covers, or `null` when none is known (drawn as a gap, never as zero).
 */
export function profileColumns(
  elevations: readonly (number | null)[],
  max: number,
): (number | null)[] {
  if (elevations.length === 0) return [];
  const count = Math.min(max, elevations.length);
  const columns: (number | null)[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = Math.floor((i * elevations.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * elevations.length) / count));
    let sum = 0;
    let known = 0;
    for (let j = from; j < to; j += 1) {
      const value = elevations[j];
      if (value !== null && value !== undefined) {
        sum += value;
        known += 1;
      }
    }
    columns.push(known === 0 ? null : sum / known);
  }
  return columns;
}
