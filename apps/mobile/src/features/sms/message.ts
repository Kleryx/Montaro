import type { StoredPosition } from '../emergency/position';

export interface SmsMessageTexts {
  /** Message with coordinates; placeholders already filled by the caller. */
  withPosition(values: {
    lat: string;
    lon: string;
    accuracy: string;
    time: string;
    link: string;
  }): string;
  withoutPosition(): string;
}

/** Coordinates with 5 decimals and a `.` separator, whatever the device locale. */
export function coord5(value: number): string {
  return value.toFixed(5);
}

export function osmLink(position: Pick<StoredPosition, 'lat' | 'lon'>): string {
  return `https://www.openstreetmap.org/?mlat=${coord5(position.lat)}&mlon=${coord5(position.lon)}`;
}

function hhmm(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Builds the SMS text. Without a position, the message says so and has no coordinates. */
export function buildSmsMessage(
  position: StoredPosition | null,
  texts: SmsMessageTexts,
  unknownAccuracy: string,
): string {
  if (position === null) return texts.withoutPosition();
  return texts.withPosition({
    lat: coord5(position.lat),
    lon: coord5(position.lon),
    accuracy: position.accuracy_m === null ? unknownAccuracy : String(Math.round(position.accuracy_m)),
    time: hhmm(position.timestamp),
    link: osmLink(position),
  });
}
