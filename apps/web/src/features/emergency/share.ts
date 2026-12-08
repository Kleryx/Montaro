import { formatDecimal, toDMS, toUTM } from '@montaro/geo';

export interface Position {
  lat: number;
  lon: number;
  /** Horizontal accuracy in metres. */
  accuracy: number;
  /** Time of the fix. */
  at: Date;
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
