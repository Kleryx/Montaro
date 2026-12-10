import type { MapLocale } from '@montaro/map-style';

import type { MapConfigResponse } from '@/features/map';
import { createPrintRenderer } from '@/features/map-print/render';
import type { TrailDetail } from '@/features/trail-page/api';

import { coverStyle } from './coverStyle';
import { fitView, trailBounds } from './geo';

/** The three sizes of a cover, like those of a photo: `thumb_400`, `medium_1024`, `large_2048`. */
export const COVER_SIZES = {
  thumb: { width: 400, height: 300, pixelRatio: 1 },
  medium: { width: 1024, height: 768, pixelRatio: 1 },
  large: { width: 1024, height: 768, pixelRatio: 2 },
} as const;
export type CoverSize = keyof typeof COVER_SIZES;

const CACHE_LIMIT = 80;
const cache = new Map<string, string>();
let queue: Promise<unknown> = Promise.resolve();

export class NoGeometryError extends Error {
  constructor() {
    super('The trail has no geometry.');
    this.name = 'NoGeometryError';
  }
}

/**
 * Draws the map cover of a trail and returns it as a data URL. Renders run one at a time (a
 * browser allows only a few WebGL contexts) and finished covers are kept for the session.
 */
export function renderTrailCover(
  trail: TrailDetail,
  config: MapConfigResponse,
  locale: MapLocale,
  size: CoverSize,
): Promise<string> {
  const key = `${trail.slug}|${locale}|${size}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const bounds = trailBounds(trail);
  if (!bounds) return Promise.reject(new NoGeometryError());
  const { width, height, pixelRatio } = COVER_SIZES[size];
  const view = fitView(bounds, width, height, Math.round(width * 0.12));

  const run = async (): Promise<string> => {
    const renderer = await createPrintRenderer({
      style: coverStyle(config, locale, trail),
      width,
      height,
      pixelRatio,
      center: view.center,
      zoom: view.zoom,
    });
    try {
      const src = await renderer.capture(view.center, view.zoom);
      if (cache.size >= CACHE_LIMIT) {
        const oldest = cache.keys().next();
        if (!oldest.done) cache.delete(oldest.value);
      }
      cache.set(key, src);
      return src;
    } finally {
      renderer.destroy();
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
