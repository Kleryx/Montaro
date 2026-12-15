'use client';

import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

const SOURCE = 'massif-page-points';
const SPRUCE = '#17251E';

export interface MassifPoint {
  id: string;
  kind: 'trail' | 'hut';
  position: [number, number];
}

function Layers({
  points,
  bbox,
}: {
  points: readonly MassifPoint[];
  bbox: [number, number, number, number] | null;
}) {
  const { map, styleVersion } = useMap();
  const data = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: points.map((point) => ({
        type: 'Feature' as const,
        properties: { kind: point.kind },
        geometry: { type: 'Point' as const, coordinates: point.position },
      })),
    }),
    [points],
  );
  useMapLayer({
    id: SOURCE,
    group: 'massif-page',
    source: { type: 'geojson', data },
    layers: [
      {
        id: `${SOURCE}-circles`,
        type: 'circle',
        paint: {
          'circle-radius': ['match', ['get', 'kind'], 'hut', 8, 5],
          'circle-color': ['match', ['get', 'kind'], 'hut', '#F2B705', SPRUCE],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      },
    ],
  });
  useEffect(() => {
    if (!map || styleVersion === 0 || !bbox) return;
    const [west, south, east, north] = bbox;
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 24, animate: false },
    );
  }, [map, styleVersion, bbox]);
  return null;
}

/** The map of the massif: the start of each trail (dark dots) and the huts (yellow dots). */
export function MassifMap({
  points,
  bbox,
  label,
}: {
  points: MassifPoint[];
  bbox: [number, number, number, number] | null;
  label: string;
}) {
  return (
    <div role="region" aria-label={label} className="h-[320px] overflow-hidden rounded-card md:h-[420px]">
      <MapView>
        <Layers points={points} bbox={bbox} />
      </MapView>
    </div>
  );
}
