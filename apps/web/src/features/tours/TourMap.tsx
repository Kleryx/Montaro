'use client';

import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';
import { TerrainToggle } from '@/features/map-terrain/TerrainToggle';

import type { Tour } from './schemas';

const LINES = 'group-tours-lines';
const POINTS = 'group-tours-points';
const LINE_LAYER = 'group-tours-line';
const LINE_CASING = 'group-tours-line-casing';
const LINE_ACTIVE = 'group-tours-line-active';
const POINT_LAYER = 'group-tours-point';
const ROUTE = '#1d4ed8';
const ACTIVE = '#f97316';
const NONE = '__none__';

function lines(tours: readonly Tour[]) {
  return {
    type: 'FeatureCollection' as const,
    features: tours.flatMap((tour) =>
      tour.trail?.line?.length
        ? [
            {
              type: 'Feature' as const,
              properties: { id: tour.id },
              geometry: { type: 'MultiLineString' as const, coordinates: tour.trail.line },
            },
          ]
        : [],
    ),
  };
}

function points(tours: readonly Tour[]) {
  return {
    type: 'FeatureCollection' as const,
    features: tours.map((tour) => ({
      type: 'Feature' as const,
      properties: { id: tour.id },
      geometry: {
        type: 'Point' as const,
        coordinates: [tour.meeting_point.lon, tour.meeting_point.lat],
      },
    })),
  };
}

/** Every point of every trail, plus every meeting point: the map shows all of them whole. */
function bounds(tours: readonly Tour[]): [[number, number], [number, number]] | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const add = ([lon, lat]: readonly [number, number]) => {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  };
  for (const tour of tours) {
    add([tour.meeting_point.lon, tour.meeting_point.lat]);
    for (const part of tour.trail?.line ?? []) for (const point of part) add(point);
  }
  return west === Infinity
    ? null
    : [
        [west, south],
        [east, north],
      ];
}

function Routes({
  tours,
  active,
  onPick,
  onHover,
}: {
  tours: readonly Tour[];
  active: string | null;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
}) {
  const { map, reducedMotion } = useMap();
  const lineData = useMemo(() => lines(tours), [tours]);
  const pointData = useMemo(() => points(tours), [tours]);

  useMapLayer({
    id: LINES,
    group: 'group-tours',
    source: { type: 'geojson', data: lineData },
    layers: [
      {
        id: LINE_CASING,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 },
      },
      {
        id: LINE_LAYER,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ROUTE, 'line-width': 4 },
      },
      {
        id: LINE_ACTIVE,
        type: 'line',
        filter: ['==', ['get', 'id'], NONE],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ACTIVE, 'line-width': 6 },
      },
    ],
  });
  useMapLayer({
    id: POINTS,
    group: 'group-tours',
    source: { type: 'geojson', data: pointData },
    layers: [
      {
        id: POINT_LAYER,
        type: 'circle',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'id'], active ?? NONE], 9, 7],
          'circle-color': ['case', ['==', ['get', 'id'], active ?? NONE], ACTIVE, ROUTE],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      },
    ],
  });

  useEffect(() => {
    if (!map) return;
    (map.getSource(LINES) as GeoJSONSource | undefined)?.setData(lineData);
    (map.getSource(POINTS) as GeoJSONSource | undefined)?.setData(pointData);
    const box = bounds(tours);
    if (box) map.fitBounds(box, { padding: 56, maxZoom: 12, animate: !reducedMotion });
  }, [map, lineData, pointData, tours, reducedMotion]);

  useEffect(() => {
    if (!map) return;
    const id = active ?? NONE;
    if (map.getLayer(LINE_ACTIVE)) map.setFilter(LINE_ACTIVE, ['==', ['get', 'id'], id]);
    if (map.getLayer(POINT_LAYER)) {
      map.setPaintProperty(POINT_LAYER, 'circle-radius', ['case', ['==', ['get', 'id'], id], 9, 7]);
      map.setPaintProperty(POINT_LAYER, 'circle-color', [
        'case',
        ['==', ['get', 'id'], id],
        ACTIVE,
        ROUTE,
      ]);
    }
  }, [map, active]);

  useEffect(() => {
    if (!map) return;
    const layers = [LINE_LAYER, LINE_ACTIVE, POINT_LAYER];
    const pick = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === 'string') onPick(id);
    };
    const enter = (event: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer';
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === 'string') onHover(id);
    };
    const leave = () => {
      map.getCanvas().style.cursor = '';
      onHover(null);
    };
    for (const layer of layers) {
      map.on('click', layer, pick);
      map.on('mousemove', layer, enter);
      map.on('mouseleave', layer, leave);
    }
    return () => {
      for (const layer of layers) {
        map.off('click', layer, pick);
        map.off('mousemove', layer, enter);
        map.off('mouseleave', layer, leave);
      }
    };
  }, [map, onPick, onHover]);

  return null;
}

/**
 * The trails of the public tours, with their meeting points, fitted to all of them. Hovering a
 * route or a card highlights both; the list next to it carries the same information.
 */
export function TourMap({
  tours,
  active,
  onPick,
  onHover,
  label,
  hint,
  overviewLabel,
  className = '',
}: {
  tours: readonly Tour[];
  active: string | null;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
  label: string;
  hint: string;
  /** Label of the four-corners button, which then fits every tour instead of the whole country. */
  overviewLabel?: string;
  className?: string;
}) {
  const overview = useMemo(() => (overviewLabel ? bounds(tours) : null), [overviewLabel, tours]);
  return (
    <div className={`flex flex-col gap-1 ${className}`} role="region" aria-label={label}>
      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border">
        <MapView
          glass
          controls={<TerrainToggle glass />}
          className="h-full"
          overview={overview && overviewLabel ? { bounds: overview, label: overviewLabel } : undefined}
        >
          <Routes tours={tours} active={active} onPick={onPick} onHover={onHover} />
        </MapView>
      </div>
      <p className="text-xs text-text-muted">{hint}</p>
    </div>
  );
}
