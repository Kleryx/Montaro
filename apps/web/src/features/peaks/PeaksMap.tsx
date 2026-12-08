'use client';

import type { GeoJSONSource, LngLatBoundsLike } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo } from 'react';

import { MapView, type MapLayerInput, useMap, useMapLayer } from '@/features/map';

import type { ReachedPeak } from './api';

const SOURCE = 'my-peaks';
const LAYERS: MapLayerInput[] = [
  {
    id: `${SOURCE}-circle`,
    type: 'circle',
    paint: {
      'circle-radius': 6,
      'circle-color': '#C2410C',
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  },
  {
    id: `${SOURCE}-label`,
    type: 'symbol',
    layout: {
      'text-field': ['get', 'name'],
      'text-size': 12,
      'text-offset': [0, 1.2],
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: { 'text-color': '#1F2937', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  },
];

function PeaksLayer({ items }: { items: ReachedPeak[] }) {
  const { map, styleVersion } = useMap();
  const data = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: items.map((item) => ({
        type: 'Feature' as const,
        properties: { id: item.poi.id, name: item.poi.name },
        geometry: item.poi.geometry,
      })),
    }),
    [items],
  );
  useMapLayer({ id: SOURCE, group: 'activities', source: { type: 'geojson', data }, layers: LAYERS });

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data);
  }, [map, styleVersion, data]);

  const box = useMemo<LngLatBoundsLike | null>(() => {
    if (items.length === 0) return null;
    const lons = items.map((i) => i.poi.geometry.coordinates[0]);
    const lats = items.map((i) => i.poi.geometry.coordinates[1]);
    return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  }, [items]);
  useEffect(() => {
    if (!map || styleVersion === 0 || !box) return;
    map.fitBounds(box, { padding: 60, animate: false, maxZoom: 12 });
  }, [map, styleVersion, box]);
  return null;
}

/** The peaks the user reached, as points. Private: only the owner sees this map. */
export function PeaksMap({ items }: { items: ReachedPeak[] }) {
  const t = useTranslations('peaks');
  return (
    <section aria-label={t('map')} className="h-96 overflow-hidden rounded-lg border border-border">
      <MapView className="h-full w-full">
        <PeaksLayer items={items} />
      </MapView>
    </section>
  );
}
