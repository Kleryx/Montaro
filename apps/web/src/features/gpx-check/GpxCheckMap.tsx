'use client';

import type { GeoJSONSource } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import type { ParseResult } from '@/features/planner-gpx/api';
import { MapView, type MapLayerInput, useMap, useMapLayer } from '@/features/map';

import { allCoordinates, bounds } from './stats';

const SOURCE = 'gpx-check';
const GROUP = 'gpx-check';

const LAYERS: MapLayerInput[] = [
  {
    id: `${SOURCE}-casing`,
    type: 'line',
    filter: ['!=', ['get', 'kind'], 'waypoint'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.85 },
  },
  {
    id: `${SOURCE}-track`,
    type: 'line',
    filter: ['==', ['get', 'kind'], 'track'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#C2410C', 'line-width': 4 },
  },
  {
    id: `${SOURCE}-route`,
    type: 'line',
    filter: ['==', ['get', 'kind'], 'route'],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#1D4ED8', 'line-width': 4, 'line-dasharray': [2, 1.5] },
  },
  {
    id: `${SOURCE}-points`,
    type: 'circle',
    filter: ['==', ['get', 'kind'], 'waypoint'],
    paint: {
      'circle-radius': 7,
      'circle-color': '#161F13',
      'circle-stroke-color': '#94F477',
      'circle-stroke-width': 3,
    },
  },
];

function collection(result: ParseResult) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      ...result.tracks.map((line) => ({
        type: 'Feature' as const,
        properties: { kind: 'track' },
        geometry: line.geometry,
      })),
      ...result.routes.map((line) => ({
        type: 'Feature' as const,
        properties: { kind: 'route' },
        geometry: line.geometry,
      })),
      ...result.waypoints.map((point) => ({
        type: 'Feature' as const,
        properties: { kind: 'waypoint' },
        geometry: { type: 'Point' as const, coordinates: [point.lon, point.lat] },
      })),
    ],
  };
}

function FileLayer({ result }: { result: ParseResult }) {
  const { map, styleVersion } = useMap();
  const data = useMemo(() => collection(result), [result]);
  useMapLayer({ id: SOURCE, group: GROUP, source: { type: 'geojson', data }, layers: LAYERS });

  // The source is read once per style; another file reaches the map through `setData`.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data);
  }, [map, styleVersion, data]);

  const box = useMemo(() => bounds(allCoordinates(result)), [result]);
  useEffect(() => {
    if (!map || styleVersion === 0 || !box) return;
    map.fitBounds(box, { padding: 48, animate: false, maxZoom: 14 });
  }, [map, styleVersion, box]);
  return null;
}

/** Everything the file holds, on the map: tracks, routes and points. */
export function GpxCheckMap({ result }: { result: ParseResult }) {
  const t = useTranslations('gpx-check');
  return (
    <section
      aria-label={t('map.label')}
      className="h-80 overflow-hidden rounded-lg border border-border md:h-[28rem]"
    >
      <MapView className="h-full w-full">
        <FileLayer result={result} />
      </MapView>
    </section>
  );
}
