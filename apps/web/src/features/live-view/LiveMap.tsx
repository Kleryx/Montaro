'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';
import type { MapLayerInput } from '@/features/map';

import {
  accuracyCircle,
  EMPTY,
  type FeatureCollection,
  lineFeatures,
  positionPoint,
} from './geometry';
import type { PublicLiveShare } from './schemas';

const FOCUS_ZOOM = 14;

/** Line styles differ by pattern and width, not only by colour: plan dashed, track solid. */
export const LAYERS: Record<string, MapLayerInput[]> = {
  'live-plan': [
    {
      id: 'live-plan-line',
      type: 'line',
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': '#7c3aed', 'line-width': 3, 'line-dasharray': [2, 2] },
    },
  ],
  'live-track': [
    {
      id: 'live-track-line',
      type: 'line',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#1d4ed8', 'line-width': 5 },
    },
  ],
  'live-accuracy': [
    {
      id: 'live-accuracy-fill',
      type: 'fill',
      paint: { 'fill-color': '#d62828', 'fill-opacity': 0.15 },
    },
    {
      id: 'live-accuracy-outline',
      type: 'line',
      paint: { 'line-color': '#d62828', 'line-width': 1.5 },
    },
  ],
  'live-position': [
    {
      id: 'live-position-dot',
      type: 'circle',
      paint: {
        'circle-radius': 9,
        'circle-color': '#d62828',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    },
  ],
};

/** One GeoJSON source with its layers; new data goes in with `setData`, not by rebuilding layers. */
function GeoJsonLayer({ id, data }: { id: string; data: FeatureCollection }) {
  const { map, styleVersion } = useMap();
  useMapLayer({
    id,
    source: { type: 'geojson', data },
    layers: LAYERS[id] ?? [],
    group: 'live',
  });
  useEffect(() => {
    const source = map?.getSource(id);
    if (source && 'setData' in source) (source as { setData(data: unknown): void }).setData(data);
  }, [map, styleVersion, id, data]);
  return null;
}

/** Centers the camera on the last position once, then leaves the camera to the viewer. */
function CenterOnPosition({ lon, lat }: { lon: number | null; lat: number | null }) {
  const { map, reducedMotion } = useMap();
  const t = useTranslations('live-view');
  const centered = useRef(false);

  const center = () => {
    if (!map || lon === null || lat === null) return;
    map.easeTo({
      center: [lon, lat],
      zoom: Math.max(map.getZoom(), FOCUS_ZOOM),
      animate: !reducedMotion,
    });
  };

  useEffect(() => {
    if (centered.current || !map || lon === null || lat === null) return;
    centered.current = true;
    map.easeTo({ center: [lon, lat], zoom: FOCUS_ZOOM, animate: false });
  }, [map, lon, lat]);

  if (lon === null || lat === null) return null;
  return (
    <div className="absolute top-2 left-2">
      <Button variant="secondary" className="shadow-sm" onClick={center}>
        {t('map.center')}
      </Button>
    </div>
  );
}

/** The last position (marker and accuracy circle), the track of the last hours and the plan. */
export function LiveMap({ share }: { share: PublicLiveShare }) {
  const last = share.last_position;
  const position = useMemo(() => positionPoint(last), [last]);
  const accuracy = useMemo(() => (last ? accuracyCircle(last) : EMPTY), [last]);
  const track = useMemo(() => lineFeatures(share.track), [share.track]);
  const plan = useMemo(() => lineFeatures(share.plan?.geometry ?? null), [share.plan]);

  return (
    <MapView className="h-full">
      <GeoJsonLayer id="live-plan" data={plan} />
      <GeoJsonLayer id="live-track" data={track} />
      <GeoJsonLayer id="live-accuracy" data={accuracy} />
      <GeoJsonLayer id="live-position" data={position} />
      <CenterOnPosition lon={last?.lon ?? null} lat={last?.lat ?? null} />
    </MapView>
  );
}
