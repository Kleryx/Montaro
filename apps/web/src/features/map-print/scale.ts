/** Paper sizes, page layout and the zoom that gives a true paper scale. */

export type Orientation = 'portrait' | 'landscape';
export type PrintScale = 25_000 | 50_000;

export const ORIENTATIONS: readonly Orientation[] = ['portrait', 'landscape'];
export const PRINT_SCALES: readonly PrintScale[] = [25_000, 50_000];

/** A4 in millimetres. */
const A4 = { short: 210, long: 297 } as const;

/** CSS pixels per inch (the web's reference pixel) and the print resolution. */
export const CSS_DPI = 96;
export const PRINT_DPI = 300;
/** MapLibre `pixelRatio`: the map is laid out in CSS pixels and drawn at 300 DPI. */
export const PRINT_PIXEL_RATIO = PRINT_DPI / CSS_DPI;
const MM_PER_INCH = 25.4;

const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
/** MapLibre uses 512 px tiles. */
const TILE_SIZE = 512;

/** Page margins and the bands above and below the map, in millimetres. */
export const MARGIN_MM = 10;
export const HEADER_MM = 14;
export const FOOTER_MM = 40;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageLayout {
  orientation: Orientation;
  /** The sheet, in millimetres. */
  page: { width: number; height: number };
  /** Where the map image sits on the sheet, in millimetres. */
  map: Rect;
  /** The map's size in CSS pixels, at paper size (96 px per inch). */
  mapPx: { width: number; height: number };
}

export function mmToCssPx(mm: number): number {
  return (mm * CSS_DPI) / MM_PER_INCH;
}

export function pageLayout(orientation: Orientation): PageLayout {
  const page =
    orientation === 'portrait'
      ? { width: A4.short, height: A4.long }
      : { width: A4.long, height: A4.short };
  const map: Rect = {
    x: MARGIN_MM,
    y: MARGIN_MM + HEADER_MM,
    width: page.width - 2 * MARGIN_MM,
    height: page.height - 2 * MARGIN_MM - HEADER_MM - FOOTER_MM,
  };
  return {
    orientation,
    page,
    map,
    mapPx: { width: Math.round(mmToCssPx(map.width)), height: Math.round(mmToCssPx(map.height)) },
  };
}

/** Ground metres covered by one CSS pixel on paper at `scale` (1 px = 25.4 / 96 mm). */
export function groundMetersPerCssPx(scale: PrintScale): number {
  return (scale * MM_PER_INCH) / CSS_DPI / 1000;
}

/**
 * The MapLibre zoom at which one CSS pixel covers `groundMetersPerCssPx(scale)` metres at
 * `latitude`, so that the map printed at 96 CSS px per inch is at the given scale.
 */
export function zoomForScale(scale: PrintScale, latitude: number): number {
  const metersPerPixelAtZoom0 =
    (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) / TILE_SIZE;
  return Math.log2(metersPerPixelAtZoom0 / groundMetersPerCssPx(scale));
}

/** The graphic scale bar: a round distance and its length on paper. */
export function scaleBar(scale: PrintScale): { meters: number; mm: number } {
  const meters = scale === 25_000 ? 1000 : 2000;
  return { meters, mm: (meters * 1000) / scale };
}
