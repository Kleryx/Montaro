'use client';

import type { GeoJSONSource } from 'maplibre-gl';
import { useEffect } from 'react';

import { useMap, useMapLayer } from '@/features/map';

import { usePlannerCursor } from './cursor';

const SOURCE = 'planner-stats-cursor';

function data(position: [number, number] | null) {
  return {
    type: 'FeatureCollection' as const,
    features: position
      ? [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: { type: 'Point' as const, coordinates: position },
          },
        ]
      : [],
  };
}

/** The marker of the profile cursor. Render it inside `MapView`. */
export function PlannerStatsMarker() {
  const { map, styleVersion } = useMap();
  const position = usePlannerCursor((state) => state.position);

  useMapLayer({
    id: SOURCE,
    group: 'planner',
    source: { type: 'geojson', data: data(null) },
    layers: [
      {
        id: `${SOURCE}-circle`,
        type: 'circle',
        paint: {
          'circle-radius': 7,
          'circle-color': '#C2410C',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      },
    ],
  });

  // Moves the marker; also after a style change, which adds the empty source again.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
    source?.setData(data(position));
  }, [map, styleVersion, position]);

  useEffect(() => () => usePlannerCursor.getState().set(null), []);
  return null;
}
