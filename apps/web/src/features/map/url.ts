export interface MapCamera {
  zoom: number;
  /** `[lon, lat]`. */
  center: [number, number];
}

const PARAM = 'map';

/** Reads `#map=<zoom>/<lat>/<lon>`; anything invalid gives `null`. */
export function parseMapHash(hash: string): MapCamera | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get(PARAM);
  if (!value) return null;
  const parts = value.split('/');
  if (parts.length !== 3) return null;
  const [zoom, lat, lon] = parts.map(Number) as [number, number, number];
  if (![zoom, lat, lon].every(Number.isFinite)) return null;
  if (zoom < 0 || zoom > 24 || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { zoom, center: [lon, lat] };
}

/** Writes the view into `hash`, keeping its other parameters. Coordinates have 5 decimals. */
export function formatMapHash(hash: string, view: MapCamera): string {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const zoom = Number(view.zoom.toFixed(2)).toString();
  const [lon, lat] = view.center;
  params.set(PARAM, `${zoom}/${lat.toFixed(5)}/${lon.toFixed(5)}`);
  // Slashes stay readable in the fragment.
  return `#${params.toString().replace(/%2F/g, '/')}`;
}
