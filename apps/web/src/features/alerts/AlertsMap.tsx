'use client';

import type { GeoJSONSource } from 'maplibre-gl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

import type { Alert } from './api';

const SOURCE = 'alerts-page';
const COLORS = { info: '#1E5BB8', warning: '#B26A00', critical: '#B3261E' } as const;

function severity<T extends string | number>(info: T, warning: T, critical: T): T {
  return ['match', ['get', 'severity'], 'critical', critical, 'warning', warning, info] as never;
}

function collection(alerts: readonly Alert[]) {
  return {
    type: 'FeatureCollection',
    features: alerts.map((alert) => ({
      type: 'Feature',
      id: alert.id,
      properties: { severity: alert.severity, type: alert.type, title: alert.title.ro },
      geometry: alert.geometry,
    })),
  } as never;
}

/**
 * Draws the given alerts with the same pattern as the `alerts` style group: outline weight,
 * hatching for critical polygons, dashed lines and a sign in the point. The tile layers of the
 * base style are hidden, so a filtered type never shows through.
 */
function AlertsLayers({ alerts }: { alerts: readonly Alert[] }) {
  const { map, styleVersion } = useMap();
  const data = useMemo(() => collection(alerts), [alerts]);
  const color = severity<string>(COLORS.info, COLORS.warning, COLORS.critical);

  useMapLayer({
    id: SOURCE,
    group: 'alerts',
    source: { type: 'geojson', data },
    layers: [
      {
        id: 'alerts-page-fill',
        type: 'fill',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': color, 'fill-opacity': severity(0.12, 0.2, 0.3) },
      },
      {
        id: 'alerts-page-hatch',
        type: 'line',
        filter: [
          'all',
          ['==', ['geometry-type'], 'Polygon'],
          ['==', ['get', 'severity'], 'critical'],
        ],
        paint: {
          'line-color': COLORS.critical,
          'line-width': 10,
          'line-offset': -5,
          'line-opacity': 0.55,
          'line-dasharray': [0.4, 0.8],
        },
      },
      {
        id: 'alerts-page-outline',
        type: 'line',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'line-color': color, 'line-width': severity(1.5, 2.5, 4.5) },
      },
      {
        id: 'alerts-page-lines',
        type: 'line',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: {
          'line-color': color,
          'line-width': severity(2, 3, 5),
          'line-dasharray': [2, 1.5],
        },
      },
      {
        id: 'alerts-page-points',
        type: 'circle',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-color': color,
          'circle-radius': severity(8, 10, 13),
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': severity(1.5, 2, 3),
        },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data);
    for (const layer of map.getStyle().layers ?? []) {
      if (layer.id.startsWith('alerts-') && !layer.id.startsWith('alerts-page-')) {
        map.setLayoutProperty(layer.id, 'visibility', 'none');
      }
    }
  }, [map, styleVersion, data]);

  return null;
}

/** The map of the active alerts (already filtered by type). */
export function AlertsMap({ alerts }: { alerts: readonly Alert[] }) {
  return (
    <MapView className="h-full w-full">
      <AlertsLayers alerts={alerts} />
    </MapView>
  );
}
