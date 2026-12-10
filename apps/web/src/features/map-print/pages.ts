/** Splits a trail into A4 map pages at a fixed scale. */

import { type Orientation, pageLayout, type PrintScale, zoomForScale } from './scale';

export const MAX_PAGES = 6;
/** Neighbouring pages share 10% of their width or height. */
export const PAGE_OVERLAP = 0.1;
/** Free space kept around the trail, as a share of the shorter side of the map. */
const EDGE_PADDING = 0.03;
const TILE_SIZE = 512;

type Position = readonly number[];
export type TrailParts = readonly (readonly Position[])[];

export interface PrintPage {
  /** Centre of the page, `[lon, lat]`. */
  center: [number, number];
}

export type PagePlan =
  | { kind: 'ok'; zoom: number; pages: PrintPage[] }
  | { kind: 'too-long'; count: number }
  | { kind: 'no-geometry' };

interface Point {
  x: number;
  y: number;
}

function project(lon: number, lat: number, worldSize: number): Point {
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * worldSize,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * worldSize,
  };
}

function unproject(point: Point, worldSize: number): [number, number] {
  const lon = (point.x / worldSize) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * point.y) / worldSize;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return [lon, lat];
}

/** Whether the segment a–b crosses the rectangle (Liang–Barsky clipping). */
function segmentHitsRect(
  a: Point,
  b: Point,
  rect: { x0: number; y0: number; x1: number; y1: number },
) {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const checks: [number, number][] = [
    [-dx, a.x - rect.x0],
    [dx, rect.x1 - a.x],
    [-dy, a.y - rect.y0],
    [dy, rect.y1 - a.y],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

/** Number of pages of `size` (stepping by `size × (1 − overlap)`) that cover `extent`. */
function count(extent: number, size: number): number {
  if (extent <= size) return 1;
  return Math.ceil((extent - size) / (size * (1 - PAGE_OVERLAP))) + 1;
}

/**
 * The pages needed to print the trail at `scale`: one page when the trail fits, otherwise a grid
 * with 10% overlap, keeping only the pages the trail crosses. More than `MAX_PAGES` is refused.
 * One zoom is used for all pages, computed from the latitude of the trail's centre.
 */
export function planPages(
  parts: TrailParts,
  scale: PrintScale,
  orientation: Orientation,
): PagePlan {
  const valid = parts.map((part) =>
    part.filter((c) => c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])),
  );
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  for (const part of valid) {
    for (const c of part) {
      west = Math.min(west, c[0] as number);
      east = Math.max(east, c[0] as number);
      south = Math.min(south, c[1] as number);
      north = Math.max(north, c[1] as number);
    }
  }
  if (west === Infinity) return { kind: 'no-geometry' };

  const zoom = zoomForScale(scale, (south + north) / 2);
  const worldSize = TILE_SIZE * 2 ** zoom;
  const { mapPx } = pageLayout(orientation);
  const width = mapPx.width;
  const height = mapPx.height;

  const projectedParts = valid.map((part) =>
    part.map((c) => project(c[0] as number, c[1] as number, worldSize)),
  );
  const corners = [project(west, north, worldSize), project(east, south, worldSize)] as const;
  const pad = EDGE_PADDING * Math.min(width, height);
  const x0 = corners[0].x - pad;
  const y0 = corners[0].y - pad;
  const x1 = corners[1].x + pad;
  const y1 = corners[1].y + pad;

  const columns = count(x1 - x0, width);
  const rows = count(y1 - y0, height);
  const stepX = width * (1 - PAGE_OVERLAP);
  const stepY = height * (1 - PAGE_OVERLAP);
  // The grid is centred on the trail.
  const left = (x0 + x1) / 2 - (width + (columns - 1) * stepX) / 2;
  const top = (y0 + y1) / 2 - (height + (rows - 1) * stepY) / 2;

  const pages: PrintPage[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const rect = {
        x0: left + column * stepX,
        y0: top + row * stepY,
        x1: left + column * stepX + width,
        y1: top + row * stepY + height,
      };
      const crossed = projectedParts.some((part) =>
        part.some((point, index) =>
          index === 0
            ? part.length === 1 && segmentHitsRect(point, point, rect)
            : segmentHitsRect(part[index - 1] as Point, point, rect),
        ),
      );
      if (!crossed) continue;
      pages.push({
        center: unproject({ x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 }, worldSize),
      });
    }
  }
  if (pages.length > MAX_PAGES) return { kind: 'too-long', count: pages.length };
  return { kind: 'ok', zoom, pages };
}

/** A point or a box on a map image, in CSS pixels from its top-left corner. */
export interface MapPoint {
  x: number;
  y: number;
}
export interface MapBox extends MapPoint {
  width: number;
  height: number;
}

/** Where `lonLat` falls on a map of `width`×`height` CSS px drawn at `center` and `zoom`. */
export function pointOnMap(
  lonLat: readonly number[],
  center: [number, number],
  zoom: number,
  width: number,
  height: number,
): MapPoint {
  const worldSize = TILE_SIZE * 2 ** zoom;
  const p = project(lonLat[0] as number, lonLat[1] as number, worldSize);
  const c = project(center[0], center[1], worldSize);
  return { x: p.x - c.x + width / 2, y: p.y - c.y + height / 2 };
}

/** The first point of the trail and its last one. */
export function trailEnds(parts: TrailParts): { start: Position; end: Position } | null {
  const first = parts.find((part) => part.length > 0)?.[0];
  const last = [...parts]
    .reverse()
    .find((part) => part.length > 0)
    ?.at(-1);
  return first && last ? { start: first, end: last } : null;
}

export interface OverviewPlan {
  center: [number, number];
  zoom: number;
  /** Each detail page as a box on the overview, in page order. */
  pages: MapBox[];
}

/**
 * The first sheet: the whole trail on one map (not at a fixed scale), with the detail pages drawn
 * on it as numbered boxes, so it is clear which sheet shows which stretch.
 */
export function planOverview(
  parts: TrailParts,
  orientation: Orientation,
  detail: { zoom: number; pages: PrintPage[] },
): OverviewPlan | null {
  const points = parts.flat().filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));
  if (points.length === 0) return null;
  const { mapPx } = pageLayout(orientation);
  const { width, height } = mapPx;
  // The detail pages are part of what the overview must show.
  const detailHalf = { w: width / 2, h: height / 2 };
  const base = TILE_SIZE;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const grow = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const c of points) {
    const p = project(c[0] as number, c[1] as number, base);
    grow(p.x, p.y);
  }
  const shrink = 2 ** -detail.zoom;
  for (const page of detail.pages) {
    const p = project(page.center[0], page.center[1], base);
    grow(p.x - detailHalf.w * shrink, p.y - detailHalf.h * shrink);
    grow(p.x + detailHalf.w * shrink, p.y + detailHalf.h * shrink);
  }
  const fill = 0.9;
  const zoom = Math.min(
    detail.zoom,
    16,
    Math.log2(
      Math.min((width * fill) / Math.max(x1 - x0, 1e-9), (height * fill) / Math.max(y1 - y0, 1e-9)),
    ),
  );
  const center = unproject({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, base);
  const factor = 2 ** (zoom - detail.zoom);
  const pages = detail.pages.map((page) => {
    const c = pointOnMap(page.center, center, zoom, width, height);
    const w = width * factor;
    const h = height * factor;
    return { x: c.x - w / 2, y: c.y - h / 2, width: w, height: h };
  });
  return { center, zoom, pages };
}
