'use client';

import type { GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import type { Activity } from '@/features/activities/api';
import { MapView, type MapLayerInput, useMap, useMapLayer } from '@/features/map';

export const ACTIVITY_SOURCE = 'activity-track';
const GROUP = 'activities';

const LAYERS: MapLayerInput[] = [
  {
    id: `${ACTIVITY_SOURCE}-casing`,
    type: 'line',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.8 },
  },
  {
    id: `${ACTIVITY_SOURCE}-line`,
    type: 'line',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#C2410C', 'line-width': 4 },
  },
];

type Geometry = Activity['geometry'];

function featureOf(geometry: Geometry) {
  return {
    type: 'FeatureCollection' as const,
    features: [{ type: 'Feature' as const, properties: {}, geometry }],
  };
}

export function trackBounds(geometry: Geometry): LngLatBoundsLike | null {
  let box: [number, number, number, number] | null = null;
  for (const [lon, lat] of geometry.coordinates) {
    if (lon === undefined || lat === undefined) continue;
    box = box
      ? [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)]
      : [lon, lat, lon, lat];
  }
  return box;
}

function TrackLayer({ geometry }: { geometry: Geometry }) {
  const { map, styleVersion } = useMap();
  const data = useMemo(() => featureOf(geometry), [geometry]);
  useMapLayer({
    id: ACTIVITY_SOURCE,
    group: GROUP,
    source: { type: 'geojson', data },
    layers: LAYERS,
  });

  // The source is read once per style; a changed track reaches the map through `setData`.
  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(ACTIVITY_SOURCE) as GeoJSONSource | undefined)?.setData(data);
  }, [map, styleVersion, data]);

  const box = useMemo(() => trackBounds(geometry), [geometry]);
  useEffect(() => {
    if (!map || styleVersion === 0 || !box) return;
    map.fitBounds(box, { padding: 40, animate: false, maxZoom: 15 });
  }, [map, styleVersion, box]);
  return null;
}

/** The recorded track on the map. */
export function ActivityMap({ geometry }: { geometry: Geometry }) {
  const t = useTranslations('activities');
  return (
    <section
      aria-label={t('detail.map')}
      className="h-80 overflow-hidden rounded-lg border border-border"
    >
      <MapView className="h-full w-full">
        <TrackLayer geometry={geometry} />
      </MapView>
    </section>
  );
}
