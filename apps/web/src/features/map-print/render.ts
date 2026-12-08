import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';

import { hasWebGL } from '@/features/map/webgl';

/** How long one page may take to load its tiles and draw. */
const PAGE_TIMEOUT_MS = 60_000;

export class PrintRenderError extends Error {
  constructor(readonly code: 'no-webgl' | 'style' | 'tiles' | 'timeout') {
    super(`Map print rendering failed: ${code}`);
    this.name = 'PrintRenderError';
  }
}

export interface PrintRenderer {
  /** Draws the map at `center` and `zoom` and returns it as a JPEG data URL. */
  capture(center: [number, number], zoom: number): Promise<string>;
  destroy(): void;
}

export interface PrintRendererOptions {
  style: StyleSpecification;
  /** Map size in CSS pixels (paper size at 96 px per inch). */
  width: number;
  height: number;
  pixelRatio: number;
  center: [number, number];
  zoom: number;
}

function withTimeout<T>(promise: Promise<T>, onTimeout: () => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout();
      reject(new PrintRenderError('timeout'));
    }, PAGE_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new PrintRenderError('style'));
      },
    );
  });
}

/**
 * An off-screen MapLibre map with the size of the printed map, drawn at `pixelRatio`. It is
 * created once and moved from page to page.
 */
export async function createPrintRenderer(options: PrintRendererOptions): Promise<PrintRenderer> {
  if (!hasWebGL()) throw new PrintRenderError('no-webgl');
  const { Map } = await import('maplibre-gl');

  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  container.dataset.testid = 'map-print-renderer';
  container.style.cssText =
    `position:fixed;left:-${options.width + 1000}px;top:0;` +
    `width:${options.width}px;height:${options.height}px;pointer-events:none;`;
  document.body.appendChild(container);

  let map: MapLibreMap;
  try {
    map = new Map({
      container,
      style: options.style,
      center: options.center,
      zoom: options.zoom,
      pixelRatio: options.pixelRatio,
      maxCanvasSize: [8192, 8192],
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      renderWorldCopies: false,
      canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    });
  } catch {
    container.remove();
    throw new PrintRenderError('no-webgl');
  }

  const destroy = () => {
    map.remove();
    container.remove();
  };

  try {
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        map.once('load', () => resolve());
        map.once('error', () => reject(new PrintRenderError('style')));
      }),
      () => undefined,
    );
  } catch (error) {
    destroy();
    throw error;
  }

  // A tile that cannot be loaded would leave a blank area on paper: the page fails instead.
  let failedTiles = 0;
  map.on('error', () => {
    failedTiles += 1;
  });

  return {
    capture(center, zoom) {
      failedTiles = 0;
      const idle = new Promise<void>((resolve, reject) => {
        map.once('idle', () =>
          failedTiles > 0 ? reject(new PrintRenderError('tiles')) : resolve(),
        );
      });
      map.jumpTo({ center, zoom, bearing: 0, pitch: 0 });
      map.triggerRepaint();
      return withTimeout(idle, () => undefined).then(() =>
        map.getCanvas().toDataURL('image/jpeg', 0.92),
      );
    },
    destroy,
  };
}
