import proj4 from 'proj4';

export interface LatLon {
  lat: number;
  lon: number;
}

/** Decimal degrees with 6 decimals: "45.445800, 25.456700". */
export function formatDecimal({ lat, lon }: LatLon): string {
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}

function dms(value: number): string {
  const abs = Math.abs(value);
  // Work in whole seconds so that rounding carries into minutes and degrees.
  const total = Math.round(abs * 3600);
  const degrees = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${degrees}°${two(minutes)}′${two(seconds)}″`;
}

/** Degrees, minutes, seconds: "45°24′04″ N, 25°27′23″ E". */
export function toDMS({ lat, lon }: LatLon): string {
  return `${dms(lat)} ${lat < 0 ? 'S' : 'N'}, ${dms(lon)} ${lon < 0 ? 'W' : 'E'}`;
}

/** UTM zone number (1–60) of a longitude: zone 34 covers 18–24° E, zone 35 covers 24–30° E. */
export function utmZone(lon: number): number {
  const normalized = ((((lon + 180) % 360) + 360) % 360) - 180;
  return Math.min(60, Math.floor((normalized + 180) / 6) + 1);
}

/** UTM on WGS84: "35 N 379311 E 5033633 N" (zone, hemisphere, easting, northing in metres). */
export function toUTM({ lat, lon }: LatLon): string {
  const zone = utmZone(lon);
  const south = lat < 0;
  const definition = `+proj=utm +zone=${zone}${south ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
  const [easting, northing] = proj4('EPSG:4326', definition, [lon, lat]) as [number, number];
  return `${zone} ${south ? 'S' : 'N'} ${Math.round(easting)} E ${Math.round(northing)} N`;
}
