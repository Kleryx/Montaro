'use client';

import type { GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import { MapView, type MapLayerInput, useMap, useMapLayer } from '@/features/map';

import type { Tracks } from './api';

const SOURCE = 'dashboard-tracks';
const LAYERS: MapLayerInput[] = [
  {
    id: `${SOURCE}-line`,
    type: 'line',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#C2410C', 'line-width': 1.5, 'line-opacity': 0.7 },
  },
];

function bounds(tracks: Tracks): LngLatBoundsLike | null {
  let box: [number, number, number, number] | null = null;
  for (const feature of tracks.features) {
    for (const [lon, lat] of feature.geometry.coordinates) {
      if (lon === undefined || lat === undefined) continue;
      box = box
        ? [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)]
        : [lon, lat, lon, lat];
    }
  }
  return box;
}

function TracksLayer({ tracks }: { tracks: Tracks }) {
  const { map, styleVersion } = useMap();
  const data = useMemo(
    () => ({ type: 'FeatureCollection' as const, features: tracks.features }),
    [tracks],
  );
  useMapLayer({ id: SOURCE, group: 'activities', source: { type: 'geojson', data }, layers: LAYERS });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data);
  }, [map, styleVersion, data]);

  const box = useMemo(() => bounds(tracks), [tracks]);
  useEffect(() => {
    if (!map || styleVersion === 0 || !box) return;
    map.fitBounds(box, { padding: 30, animate: false, maxZoom: 13 });
  }, [map, styleVersion, box]);
  return null;
}

/** All of the user's own tracks in the interval, as thin lines. Private: only the owner sees it. */
export function TracksMap({ tracks }: { tracks: Tracks }) {
  const t = useTranslations('activity-dashboard');
  return (
    <section aria-labelledby="dashboard-map" className="flex flex-col gap-2">
      <h2 id="dashboard-map" className="text-lg font-semibold">
        {t('map.title')}
      </h2>
      {tracks.truncated && <p className="text-sm text-text-muted">{t('map.truncated')}</p>}
      <div className="h-96 overflow-hidden rounded-lg border border-border">
        <MapView className="h-full w-full">
          <TracksLayer tracks={tracks} />
        </MapView>
      </div>
    </section>
  );
}
