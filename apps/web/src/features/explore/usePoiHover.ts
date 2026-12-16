'use client';

import { useEffect, useRef } from 'react';

import { useMap, useMapHover } from '../map';

/** The points of interest layer of the style (`packages/map-style`, `poiLayers`). */
const POI_LAYER = 'pois';
export const POI_HOVER_LAYER = 'explore-poi-hover';
const NONE = ['==', ['get', 'id'], ''];
/** The hovered icon grows from its usual size to this one, and stays there. */
const NORMAL = 1;
const GROWN = 1.35;
const GROW_MS = 180;

/**
 * The icon under the pointer grows and stays large until the pointer leaves (#637, #1423): a copy of
 * it on its own layer, whose `icon-size` is animated. It never shrinks back while hovered. With
 * reduced motion it is large at once.
 */
export function usePoiHover(): void {
  const { map, styleVersion, reducedMotion } = useMap();
  const frame = useRef<number | null>(null);
  const current = useRef<string | null>(null);

  useEffect(() => {
    if (!map || styleVersion === 0 || !map.getLayer(POI_LAYER)) return;
    if (!map.getLayer(POI_HOVER_LAYER)) {
      map.addLayer({
        id: POI_HOVER_LAYER,
        type: 'symbol',
        source: 'pois',
        'source-layer': 'pois',
        filter: NONE as never,
        layout: {
          'icon-image': ['concat', 'poi-', ['get', 'category']],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-size': GROWN,
        },
      });
    }
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [map, styleVersion]);

  useMapHover([POI_LAYER], (event) => {
    if (!map || !map.getLayer(POI_HOVER_LAYER)) return;
    const id = (event?.features?.[0]?.properties?.id as string | undefined) ?? null;
    if (id === current.current) return;
    current.current = id;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    map.setFilter(POI_HOVER_LAYER, (id ? ['==', ['get', 'id'], id] : NONE) as never);
    if (!id || reducedMotion) {
      map.setLayoutProperty(POI_HOVER_LAYER, 'icon-size', GROWN);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / GROW_MS));
      const eased = 1 - (1 - t) ** 3;
      map.setLayoutProperty(POI_HOVER_LAYER, 'icon-size', NORMAL + (GROWN - NORMAL) * eased);
      frame.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    frame.current = requestAnimationFrame(step);
  });
}
