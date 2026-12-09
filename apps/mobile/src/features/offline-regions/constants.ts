/** Limits and size constants of the offline map regions (issue #174). */

/** Largest side of a region, in kilometres. */
export const MAX_REGION_SIDE_KM = 50;
export const MIN_ZOOM = 8;
export const DEFAULT_MAX_ZOOM = 15;
export const EXTENDED_MAX_ZOOM = 16;

/** Free space that must stay on the phone after the download, on top of the estimated size. */
export const FREE_SPACE_MARGIN_BYTES = 200 * 1024 * 1024;

export const BYTES_PER_GB = 1024 * 1024 * 1024;
export const LIMIT_OPTIONS_GB = [1, 2, 4] as const;
export type LimitGb = (typeof LIMIT_OPTIONS_GB)[number];
export const DEFAULT_LIMIT_GB: LimitGb = 2;

/**
 * Average size of one vector tile per zoom level, in bytes. These are rough estimates for the
 * Montaro Outdoor style over Romanian mountains; the real size is only known after the download.
 */
export const AVG_TILE_BYTES: Readonly<Record<number, number>> = {
  8: 40_000,
  9: 45_000,
  10: 50_000,
  11: 55_000,
  12: 60_000,
  13: 65_000,
  14: 70_000,
  15: 75_000,
  16: 80_000,
};

export const MAX_NAME_LENGTH = 60;
