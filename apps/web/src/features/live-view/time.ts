/** The page asks the API again this often. */
export const REFRESH_MS = 30_000;
/** Without a new position for longer than this, the page warns. */
export const STALE_AFTER_MINUTES = 15;

/** Whole minutes between `recordedAt` and `now`; `null` for an unreadable date; never negative. */
export function minutesSince(recordedAt: string, now: number): number | null {
  const time = Date.parse(recordedAt);
  if (Number.isNaN(time)) return null;
  return Math.max(0, Math.floor((now - time) / 60_000));
}

/** Local time of the viewer as `hh:mm`; `null` for an unreadable date. */
export function formatClock(recordedAt: string): string | null {
  const date = new Date(recordedAt);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
