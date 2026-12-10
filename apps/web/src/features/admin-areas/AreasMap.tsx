'use client';

import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

import { buildMultiPolygon, type Position, positionsOf } from './geometry';
import type { Area } from './schemas';

const AREAS_SOURCE = 'admin-areas-massifs';
const DRAW_SOURCE = 'admin-areas-draw';
const EMPTY = { type: 'FeatureCollection', features: [] } as const;

function areasData(areas: readonly Area[], hiddenId: string | null) {
  return {
    type: 'FeatureCollection',
    features: areas
      .filter((area) => area.id !== hiddenId)
      .map((area) => ({
        type: 'Feature',
        properties: { id: area.id, name: area.name },
        geometry: area.geometry,
      })),
  };
}

function drawData(points: readonly Position[]) {
  const features: unknown[] = points.map((coordinates, index) => ({
    type: 'Feature',
    properties: { index: index + 1 },
    geometry: { type: 'Point', coordinates },
  }));
  const geometry = buildMultiPolygon(points);
  if (geometry) features.push({ type: 'Feature', properties: {}, geometry });
  else if (points.length >= 2) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: points },
    });
  }
  return { type: 'FeatureCollection', features };
}

interface Props {
  areas: readonly Area[];
  /** The massif being edited: its stored outline is replaced by the drawing. */
  hiddenId: string | null;
  points: readonly Position[];
  /** Fit the map to this massif when it changes. */
  focus: Area | null;
  onAdd: (point: Position) => void;
}

function Layers({ areas, hiddenId, points, focus, onAdd }: Props) {
  const { map, styleVersion, reducedMotion } = useMap();
  useMapLayer({
    id: AREAS_SOURCE,
    group: 'overlay',
    source: { type: 'geojson', data: areasData(areas, hiddenId) as never },
    layers: [
      {
        id: `${AREAS_SOURCE}-fill`,
        type: 'fill',
        paint: { 'fill-color': '#1d4ed8', 'fill-opacity': 0.1 },
      },
      {
        id: `${AREAS_SOURCE}-line`,
        type: 'line',
        paint: { 'line-color': '#1d4ed8', 'line-width': 2, 'line-dasharray': [2, 2] },
      },
    ],
  });
  useMapLayer({
    id: DRAW_SOURCE,
    group: 'overlay',
    source: { type: 'geojson', data: drawData(points) as never },
    layers: [
      {
        id: `${DRAW_SOURCE}-fill`,
        type: 'fill',
        filter: ['==', ['geometry-type'], 'MultiPolygon'],
        paint: { 'fill-color': '#c2410c', 'fill-opacity': 0.25 },
      },
      {
        id: `${DRAW_SOURCE}-line`,
        type: 'line',
        filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiPolygon']]],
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
    (map.getSource(AREAS_SOURCE) as GeoJSONSource | undefined)?.setData(
      areasData(areas, hiddenId) as never,
    );
  }, [map, styleVersion, areas, hiddenId]);

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(DRAW_SOURCE) as GeoJSONSource | undefined)?.setData(
      (points.length > 0 ? drawData(points) : EMPTY) as never,
    );
  }, [map, styleVersion, points]);

  useEffect(() => {
    if (!map || styleVersion === 0 || !focus) return;
    const positions = positionsOf(focus.geometry);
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
  }, [map, styleVersion, focus, reducedMotion]);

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

/** The map with all massifs; clicks add corners to the outline being drawn. */
export function AreasMap(props: Props) {
  const t = useTranslations('admin-areas');
  return (
    <div
      role="group"
      aria-label={t('draw.mapLabel')}
      className="h-96 overflow-hidden rounded-card border border-border shadow-card"
    >
      <MapView className="size-full">
        <Layers {...props} />
      </MapView>
    </div>
  );
}
