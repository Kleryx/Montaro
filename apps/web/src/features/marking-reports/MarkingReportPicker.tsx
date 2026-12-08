'use client';

import type { GeoJSONSource, MapMouseEvent } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';
import type { TrailDetail } from '@/features/trail-page/api';

const LINE_SOURCE = 'marking-report-line';
const POINT_SOURCE = 'marking-report-point';

export type ReportPosition = { lon: number; lat: number };

function Layers({
  trail,
  position,
  onPick,
}: {
  trail: TrailDetail;
  position: ReportPosition | null;
  onPick: (position: ReportPosition) => void;
}) {
  const { map, styleVersion } = useMap();
  const parts = useMemo(() => trail.geometry?.coordinates ?? [], [trail.geometry]);

  useMapLayer({
    id: LINE_SOURCE,
    group: 'marking-reports',
    source: {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: { type: 'MultiLineString', coordinates: parts },
      },
    },
    layers: [
      {
        id: `${LINE_SOURCE}-line`,
        type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#C2410C', 'line-width': 4 },
      },
    ],
  });

  useMapLayer({
    id: POINT_SOURCE,
    group: 'marking-reports',
    source: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    layers: [
      {
        id: `${POINT_SOURCE}-dot`,
        type: 'circle',
        paint: {
          'circle-radius': 8,
          'circle-color': '#ffffff',
          'circle-stroke-width': 4,
          'circle-stroke-color': '#1E5BB8',
        },
      },
    ],
  });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const source = map.getSource(POINT_SOURCE) as GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: position
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [position.lon, position.lat] },
            },
          ]
        : [],
    });
  }, [map, styleVersion, position]);

  useEffect(() => {
    if (!map || styleVersion === 0 || !trail.bbox || trail.bbox.length < 4) return;
    const [west, south, east, north] = trail.bbox as [number, number, number, number];
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 24, animate: false },
    );
  }, [map, styleVersion, trail.bbox]);

  useEffect(() => {
    if (!map) return;
    const listener = (event: MapMouseEvent) =>
      onPick({ lon: event.lngLat.lng, lat: event.lngLat.lat });
    map.on('click', listener);
    return () => {
      map.off('click', listener);
    };
  }, [map, onPick]);

  return null;
}

/** The trail map inside the dialog: a click chooses where the marking is. */
export function MarkingReportPicker({
  trail,
  position,
  onPick,
}: {
  trail: TrailDetail;
  position: ReportPosition | null;
  onPick: (position: ReportPosition) => void;
}) {
  const t = useTranslations('marking-reports');
  return (
    <div
      role="group"
      aria-label={t('form.mapLabel')}
      className="h-56 overflow-hidden rounded-md border border-border"
    >
      <MapView className="h-full">
        <Layers trail={trail} position={position} onPick={onPick} />
      </MapView>
    </div>
  );
}
