'use client';

import { useEffect, useRef } from 'react';

import { useMap, useMapHover } from '../map';

/** The points of interest layer of the style (`packages/map-style`, `poiLayers`). */
const POI_LAYER = 'pois';
export const POI_HOVER_LAYER = 'explore-poi-hover';
const NONE = ['==', ['get', 'id'], ''];
/** Size of the hovered icon at rest, and the extra size at the top of the hop. */
const REST = 1.2;
const HOP = 0.25;
const HOP_MS = 260;

/**
 * The icon under the pointer hops once and stays a little larger (#637): a copy of it on its own
 * layer, whose `icon-size` is animated. With reduced motion it only grows, without the hop.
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
          'icon-size': REST,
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
      map.setLayoutProperty(POI_HOVER_LAYER, 'icon-size', REST);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / HOP_MS);
      map.setLayoutProperty(POI_HOVER_LAYER, 'icon-size', REST + HOP * Math.sin(Math.PI * t));
      frame.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    frame.current = requestAnimationFrame(step);
  });
}
