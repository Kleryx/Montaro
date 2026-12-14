import { formatDecimal, toDMS, toUTM } from '@montaro/geo';

export interface Position {
  lat: number;
  lon: number;
  /** Horizontal accuracy in metres. */
  accuracy: number;
  /** Time of the fix. */
  at: Date;
  /** Altitude in metres above sea level, when the device reports it. */
  altitude?: number | null;
  /** Vertical accuracy in metres, when the device reports it. */
  altitudeAccuracy?: number | null;
}

/** A fix older than this is shown as stale. */
export const STALE_AFTER_MS = 2 * 60_000;
/** A horizontal accuracy worse than this is shown as imprecise. */
export const IMPRECISE_ABOVE_M = 100;

/** Whole minutes since the fix, never negative. */
export function ageMinutes(position: Position, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - position.at.getTime()) / 60_000));
}

export function isStale(position: Position, now: Date): boolean {
  return now.getTime() - position.at.getTime() > STALE_AFTER_MS;
}

export function isImprecise(position: Position): boolean {
  return position.accuracy > IMPRECISE_ABOVE_M;
}

/** Altitude rounded to the metre, or null when the device did not give one. */
export function altitudeOf(position: Position): number | null {
  const value = position.altitude;
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null;
}

export function formatTime(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function mapLink({ lat, lon }: Position): string {
  const a = lat.toFixed(6);
  const o = lon.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${a}&mlon=${o}#map=16/${a}/${o}`;
}

/** The message sent to a dispatcher or a companion: coordinates, accuracy, time and a map link, and the landmark description when there is one. */
export function shareText(
  position: Position,
  template: (v: Record<string, string>) => string,
  description = '',
) {
  const base = template({
    lat: position.lat.toFixed(6),
    lon: position.lon.toFixed(6),
    accuracy: String(Math.round(position.accuracy)),
    time: formatTime(position.at),
    link: mapLink(position),
  });
  return description ? `${base} ${description}` : base;
}

export function formats(position: Position) {
  return {
    decimal: formatDecimal(position),
    dms: toDMS(position),
    utm: toUTM(position),
  };
}
