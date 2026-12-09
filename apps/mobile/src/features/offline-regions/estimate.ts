import {
  AVG_TILE_BYTES,
  BYTES_PER_GB,
  EXTENDED_MAX_ZOOM,
  FREE_SPACE_MARGIN_BYTES,
  MAX_NAME_LENGTH,
  MAX_REGION_SIDE_KM,
  MIN_ZOOM,
} from './constants';

/** `[west, south, east, north]` in degrees. */
export type Bbox = readonly [number, number, number, number];

export interface Estimate {
  tileCount: number;
  bytes: number;
}

const KM_PER_DEGREE = 111.32;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function tileX(lon: number, zoom: number): number {
  const n = 2 ** zoom;
  return clamp(Math.floor(((lon + 180) / 360) * n), 0, n - 1);
}

function tileY(lat: number, zoom: number): number {
  const n = 2 ** zoom;
  const rad = (clamp(lat, -85.0511, 85.0511) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return clamp(Math.floor(y), 0, n - 1);
}

/** Number of web-mercator tiles that cover the rectangle at one zoom level. */
export function tileCountAt(bbox: Bbox, zoom: number): number {
  const [west, south, east, north] = bbox;
  const columns = tileX(east, zoom) - tileX(west, zoom) + 1;
  const rows = tileY(south, zoom) - tileY(north, zoom) + 1;
  return Math.max(0, columns) * Math.max(0, rows);
}

/** Tiles times the average tile size of each zoom level, from `minZoom` to `maxZoom`. */
export function estimateRegion(bbox: Bbox, minZoom: number, maxZoom: number): Estimate {
  let tileCount = 0;
  let bytes = 0;
  for (let zoom = minZoom; zoom <= maxZoom; zoom += 1) {
    const count = tileCountAt(bbox, zoom);
    tileCount += count;
    bytes += count * (AVG_TILE_BYTES[zoom] ?? AVG_TILE_BYTES[EXTENDED_MAX_ZOOM] ?? 0);
  }
  return { tileCount, bytes };
}

/** Width and height of the rectangle in kilometres. */
export function bboxSizeKm(bbox: Bbox): { widthKm: number; heightKm: number } {
  const [west, south, east, north] = bbox;
  const middleLat = ((south + north) / 2) * (Math.PI / 180);
  return {
    widthKm: Math.abs(east - west) * KM_PER_DEGREE * Math.cos(middleLat),
    heightKm: Math.abs(north - south) * KM_PER_DEGREE,
  };
}

export function isInside(bbox: Bbox, bounds: Bbox): boolean {
  return (
    bbox[0] >= bounds[0] && bbox[1] >= bounds[1] && bbox[2] <= bounds[2] && bbox[3] <= bounds[3]
  );
}

export type CheckFailure =
  | 'invalid_area'
  | 'area_too_large'
  | 'outside_coverage'
  | 'name_required'
  | 'invalid_zoom'
  | 'insufficient_space'
  | 'limit_reached';

export interface CheckInput {
  name: string;
  bbox: Bbox;
  minZoom: number;
  maxZoom: number;
  /** Covered area of the map (`max_bounds`); `null` when the map configuration is unknown. */
  maxBounds: Bbox | null;
  /** Free space on the phone, or `null` when it cannot be read. */
  freeBytes: number | null;
  /** Bytes already taken by the regions on the phone. */
  usedBytes: number;
  limitBytes: number;
}

export type CheckResult =
  | { ok: true; estimate: Estimate }
  | { ok: false; code: CheckFailure; estimate: Estimate | null };

/**
 * Checks a new region in the order the user can fix things: name, zoom, size of the area,
 * coverage, free space, total limit. Unknown free space or unknown coverage refuse the download
 * (the most restrictive choice).
 */
export function checkDownload(input: CheckInput): CheckResult {
  const { name, bbox, minZoom, maxZoom, maxBounds, freeBytes, usedBytes, limitBytes } = input;
  const fail = (code: CheckFailure, estimate: Estimate | null = null): CheckResult => ({
    ok: false,
    code,
    estimate,
  });
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) return fail('name_required');
  if (
    !Number.isInteger(minZoom) ||
    !Number.isInteger(maxZoom) ||
    minZoom < MIN_ZOOM ||
    maxZoom > EXTENDED_MAX_ZOOM ||
    maxZoom < minZoom
  ) {
    return fail('invalid_zoom');
  }
  if (!(bbox[2] > bbox[0]) || !(bbox[3] > bbox[1])) return fail('invalid_area');
  const { widthKm, heightKm } = bboxSizeKm(bbox);
  if (widthKm > MAX_REGION_SIDE_KM || heightKm > MAX_REGION_SIDE_KM) return fail('area_too_large');
  if (maxBounds === null || !isInside(bbox, maxBounds)) return fail('outside_coverage');
  const estimate = estimateRegion(bbox, minZoom, maxZoom);
  if (freeBytes === null || freeBytes < estimate.bytes + FREE_SPACE_MARGIN_BYTES) {
    return fail('insufficient_space', estimate);
  }
  if (usedBytes + estimate.bytes > limitBytes) return fail('limit_reached', estimate);
  return { ok: true, estimate };
}

export function gbToBytes(gb: number): number {
  return gb * BYTES_PER_GB;
}

export interface FormattedSize {
  value: string;
  unit: 'KB' | 'MB' | 'GB';
}

/** Size with one unit; the number uses the decimal separator of `locale`. */
export function formatSize(bytes: number, locale: string): FormattedSize {
  const format = (n: number, digits: number): string =>
    n.toLocaleString(locale, { maximumFractionDigits: digits });
  if (bytes >= BYTES_PER_GB) return { value: format(bytes / BYTES_PER_GB, 1), unit: 'GB' };
  if (bytes >= 1024 * 1024) return { value: format(bytes / (1024 * 1024), 0), unit: 'MB' };
  return { value: format(bytes / 1024, 0), unit: 'KB' };
}
