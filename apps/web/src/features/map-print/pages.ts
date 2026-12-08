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
