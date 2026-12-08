import { buildStyle, type MapLocale } from '@montaro/map-style';
import type { StyleSpecification } from 'maplibre-gl';

import { type MapConfigResponse, withDataVersion } from '@/features/map';

import type { TrailParts } from './pages';

const TRAIL_SOURCE = 'map-print-trail';

/** The "Soare" (sun) theme, built for paper, with the trail drawn on top. */
export function printStyle(
  config: MapConfigResponse,
  locale: MapLocale,
  parts: TrailParts,
): StyleSpecification {
  const style = buildStyle({
    theme: 'sun',
    locale,
    config: withDataVersion(config),
  }) as StyleSpecification;
  return {
    ...style,
    sources: {
      ...style.sources,
      [TRAIL_SOURCE]: {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'MultiLineString',
            coordinates: parts.map((part) => part.map((c) => [c[0] as number, c[1] as number])),
          },
        },
      },
    },
    layers: [
      ...style.layers,
      {
        id: `${TRAIL_SOURCE}-casing`,
        type: 'line',
        source: TRAIL_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 7 },
      },
      {
        id: `${TRAIL_SOURCE}-line`,
        type: 'line',
        source: TRAIL_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#C2410C', 'line-width': 3.5 },
      },
    ],
  };
}
