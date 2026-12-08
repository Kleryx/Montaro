'use client';

import type { GeoJSONSource } from 'maplibre-gl';
import { useEffect } from 'react';

import { useMap, useMapLayer } from '@/features/map';

import { type ExitRoute, useExitsOverlay } from './store';

export const EXITS_SOURCE = 'trail-exits-routes';

function toCollection(routes: ExitRoute[]) {
  return {
    type: 'FeatureCollection' as const,
    features: routes.map((route) => ({
      type: 'Feature' as const,
      properties: { label: route.label },
      geometry: route.geometry,
    })),
  };
}

/**
 * Draws the exit routes as dashed lines with a text label. It must be rendered inside `MapView`
 * (for example from `TrailMap`); `ExitsSection` cannot, because it sits outside the map.
 */
export function ExitsMapLayer() {
  const routes = useExitsOverlay((state) => state.routes);
  const { map, styleVersion } = useMap();

  useMapLayer({
    id: EXITS_SOURCE,
    group: 'trail-page',
    source: { type: 'geojson', data: toCollection(routes) },
    layers: [
      {
        id: `${EXITS_SOURCE}-line`,
        type: 'line',
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': '#1E5BB8', 'line-width': 3, 'line-dasharray': [2, 2] },
      },
      {
        id: `${EXITS_SOURCE}-label`,
        type: 'symbol',
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 13,
        },
        paint: { 'text-color': '#102A5C', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      },
    ],
  });

  // Keeps the data current when the routes change after the layer was added.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = map.getSource(EXITS_SOURCE) as GeoJSONSource | undefined;
    source?.setData(toCollection(routes));
  }, [map, styleVersion, routes]);

  return null;
}
