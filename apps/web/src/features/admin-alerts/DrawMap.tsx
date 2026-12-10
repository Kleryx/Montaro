'use client';

import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

import { buildGeometry, type DrawMode, type Position, positionsOf } from './geometry';
import type { Geometry } from './schemas';

const DRAW_SOURCE = 'admin-alert-draw';
const AREA_SOURCE = 'admin-alert-area';
const EMPTY = { type: 'FeatureCollection', features: [] } as const;

function drawData(mode: DrawMode, points: readonly Position[]) {
  const features: unknown[] = points.map((coordinates, index) => ({
    type: 'Feature',
    properties: { index: index + 1 },
    geometry: { type: 'Point', coordinates },
  }));
  const geometry = buildGeometry(mode, points);
  if (geometry) features.push({ type: 'Feature', properties: {}, geometry });
  else if (mode !== 'point' && points.length >= 2) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: points },
    });
  }
  return { type: 'FeatureCollection', features };
}

function DrawLayers({
  mode,
  points,
  area,
  onAdd,
}: {
  mode: DrawMode;
  points: readonly Position[];
  area: Geometry | null;
  onAdd: (point: Position) => void;
}) {
  const { map, styleVersion, reducedMotion } = useMap();
  useMapLayer({
    id: AREA_SOURCE,
    group: 'overlay',
    source: {
      type: 'geojson',
      data: area ? { type: 'Feature', properties: {}, geometry: area as never } : EMPTY,
    },
    layers: [
      {
        id: `${AREA_SOURCE}-fill`,
        type: 'fill',
        paint: { 'fill-color': '#1d4ed8', 'fill-opacity': 0.12 },
      },
      {
        id: `${AREA_SOURCE}-line`,
        type: 'line',
        paint: { 'line-color': '#1d4ed8', 'line-width': 3, 'line-dasharray': [2, 2] },
      },
    ],
  });
  useMapLayer({
    id: DRAW_SOURCE,
    group: 'overlay',
    source: { type: 'geojson', data: drawData(mode, points) as never },
    layers: [
      {
        id: `${DRAW_SOURCE}-fill`,
        type: 'fill',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': '#c2410c', 'fill-opacity': 0.25 },
      },
      {
        id: `${DRAW_SOURCE}-line`,
        type: 'line',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
        paint: { 'line-color': '#c2410c', 'line-width': 3 },
      },
      {
        id: `${DRAW_SOURCE}-points`,
        type: 'circle',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 7,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#c2410c',
          'circle-stroke-width': 3,
        },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(DRAW_SOURCE) as GeoJSONSource | undefined)?.setData(
      drawData(mode, points) as never,
    );
  }, [map, styleVersion, mode, points]);

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(AREA_SOURCE) as GeoJSONSource | undefined)?.setData(
      (area ? { type: 'Feature', properties: {}, geometry: area } : EMPTY) as never,
    );
    if (!area) return;
    const positions = positionsOf(area);
    if (positions.length === 0) return;
    const lons = positions.map((p) => p[0]);
    const lats = positions.map((p) => p[1]);
    map.fitBounds(
      [
        [Math.min(...lons), Math.min(...lats)],
        [Math.max(...lons), Math.max(...lats)],
      ],
      { padding: 24, animate: !reducedMotion },
    );
  }, [map, styleVersion, area, reducedMotion]);

  useEffect(() => {
    if (!map) return;
    const listener = (event: MapMouseEvent) => onAdd([event.lngLat.lng, event.lngLat.lat]);
    map.on('click', listener);
    return () => {
      map.off('click', listener);
    };
  }, [map, onAdd]);

  return null;
}

/** The map where the alert zone is drawn; clicks add points. */
export function DrawMap(props: {
  mode: DrawMode;
  points: readonly Position[];
  area: Geometry | null;
  onAdd: (point: Position) => void;
}) {
  const t = useTranslations('admin-alerts');
  return (
    <div
      role="group"
      aria-label={t('draw.mapLabel')}
      className="h-80 overflow-hidden rounded-card border border-border shadow-card"
    >
      <MapView className="size-full">
        <DrawLayers {...props} />
      </MapView>
    </div>
  );
}
