import type { LonLat } from './polyline';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function point(p: readonly number[]): string | null {
  const [lon, lat, ele] = p;
  if (typeof lon !== 'number' || typeof lat !== 'number') return null;
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  const elevation = typeof ele === 'number' && Number.isFinite(ele) ? `<ele>${ele}</ele>` : '';
  return `<trkpt lat="${lat}" lon="${lon}">${elevation}</trkpt>`;
}

/**
 * A GPX 1.1 document built from the saved geometry. Every line becomes its own `<trkseg>`, so a
 * gap in the data is never joined. Elevation is written only where the geometry has it.
 */
export function buildGpx(name: string, lines: readonly (readonly (readonly number[])[])[]): string {
  const segments = lines
    .map((line) => line.map(point).filter((p): p is string => p !== null))
    .filter((pts) => pts.length > 0)
    .map((pts) => `<trkseg>${pts.join('')}</trkseg>`)
    .join('');
  const attribution = escapeXml(OSM_ATTRIBUTION);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<gpx version="1.1" creator="Montaro" xmlns="http://www.topografix.com/GPX/1/1">' +
    `<metadata><name>${escapeXml(name)}</name>` +
    `<desc>${attribution}. Data: ODbL 1.0, https://www.openstreetmap.org/copyright</desc>` +
    `<copyright author="OpenStreetMap contributors"><license>https://opendatacommons.org/licenses/odbl/1-0/</license></copyright>` +
    '</metadata>' +
    `<trk><name>${escapeXml(name)}</name><desc>${attribution}</desc>${segments}</trk>` +
    '</gpx>'
  );
}

/** A file name safe on every system, without extension. */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'traseu';
}

export type { LonLat };
