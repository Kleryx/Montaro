import { decodePolyline, encodePolyline, type LonLat } from './polyline';

/** A route must fit in less than 2 KB of text to become a QR code. */
export const QR_MAX_BYTES = 2048;
const PREFIX = 'MONTARO-ROUTE/1';

export interface SharedRoute {
  name: string;
  /** Separate parts; a gap in the data stays a gap. */
  lines: LonLat[][];
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** The text of the QR code: prefix, name and one polyline (precision 5) per part. */
export function encodeRoute(route: SharedRoute): string {
  const name = encodeURIComponent(route.name);
  const lines = route.lines.filter((line) => line.length > 0).map(encodePolyline);
  return [PREFIX, name, lines.join('~')].join('\n');
}

/** `null` when the route does not fit in a QR code; the caller shows the "too long" message. */
export function routeToQrText(route: SharedRoute): string | null {
  const text = encodeRoute(route);
  return byteLength(text) < QR_MAX_BYTES ? text : null;
}

/** Reads the text of a scanned code; `null` when it is not a Montaro route. */
export function decodeRoute(text: string): SharedRoute | null {
  const [prefix, rawName, rawLines, ...rest] = text.split('\n');
  if (prefix !== PREFIX || rawName === undefined || rawLines === undefined || rest.length > 0) {
    return null;
  }
  let name: string;
  try {
    name = decodeURIComponent(rawName);
  } catch {
    return null;
  }
  const lines: LonLat[][] = [];
  for (const part of rawLines.split('~')) {
    if (part === '') continue;
    const points = decodePolyline(part);
    if (!points) return null;
    if (points.some(([lon, lat]) => Math.abs(lon) > 180 || Math.abs(lat) > 90)) return null;
    lines.push(points);
  }
  if (lines.length === 0) return null;
  return { name, lines };
}
