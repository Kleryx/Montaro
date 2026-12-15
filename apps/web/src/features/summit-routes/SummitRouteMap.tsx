'use client';

import { MARKING_FILL } from '@montaro/ui';
import type { GeoJSONSource } from 'maplibre-gl';
import { useEffect } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

import type { SummitRoute } from './api';
import { splitByLegs } from './geometry';

const SOURCE = 'summit-route';
const FALLBACK = '#6B7A70';

function colorOf(marking: SummitRoute['legs'][number]['marking']): string {
  const color = marking?.color as keyof typeof MARKING_FILL | undefined;
  return (color && MARKING_FILL[color]) || FALLBACK;
}

function Route({ route }: { route: SummitRoute }) {
  const { map, styleVersion } = useMap();
  useMapLayer({
    id: SOURCE,
    group: 'summit-route',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: [
      {
        id: `${SOURCE}-casing`,
        type: 'line',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 8 },
      },
      {
        id: `${SOURCE}-line`,
        type: 'line',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4.5 },
      },
      {
        id: `${SOURCE}-ends`,
        type: 'circle',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 7,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 3,
          'circle-stroke-color': '#ffffff',
        },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const coords = route.geom.coordinates;
    const pieces = splitByLegs(coords, route.legs);
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: [
        ...pieces.map((piece, i) => ({
          type: 'Feature' as const,
          properties: { color: colorOf(route.legs[i]?.marking ?? null) },
          geometry: { type: 'LineString' as const, coordinates: piece as number[][] },
        })),
        {
          type: 'Feature' as const,
          properties: { color: '#2F6B3A' },
          geometry: { type: 'Point' as const, coordinates: coords[0] as number[] },
        },
        {
          type: 'Feature' as const,
          properties: { color: '#101915' },
          geometry: { type: 'Point' as const, coordinates: coords[coords.length - 1] as number[] },
        },
      ],
    });
    const lons = coords.map((c) => c[0] as number);
    const lats = coords.map((c) => c[1] as number);
    map.fitBounds(
      [
        [Math.min(...lons), Math.min(...lats)],
        [Math.max(...lons), Math.max(...lats)],
      ],
      { padding: 40, animate: false, maxZoom: 15 },
    );
  }, [map, styleVersion, route]);
  return null;
}

/** The ascent on the map, each piece in the colour of the marked trail it follows. */
export function SummitRouteMap({ route, label }: { route: SummitRoute; label: string }) {
  return (
    <div role="group" aria-label={label} className="h-72 overflow-hidden rounded-card border border-border shadow-card">
      <MapView className="h-full">
        <Route route={route} />
      </MapView>
    </div>
  );
}
