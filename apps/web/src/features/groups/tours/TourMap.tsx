'use client';

import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useMemo } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

import type { Tour } from './schemas';

const SOURCE = 'group-tours-data';
const LAYER = 'group-tours-points';
const POINT_COLOR = '#1d4ed8';

function collection(tours: readonly Tour[]) {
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

function Points({ tours, onPick }: { tours: readonly Tour[]; onPick: (id: string) => void }) {
  const { map, reducedMotion } = useMap();
  const data = useMemo(() => collection(tours), [tours]);

  useMapLayer({
    id: SOURCE,
    group: 'group-tours',
    source: { type: 'geojson', data },
    layers: [
      {
        id: LAYER,
        type: 'circle',
        paint: {
          'circle-radius': 9,
          'circle-color': POINT_COLOR,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 3,
        },
      },
    ],
  });

  useEffect(() => {
    if (!map) return;
    (map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(data);
    if (tours.length === 0) return;
    let west = Infinity;
    let south = Infinity;
    let east = -Infinity;
    let north = -Infinity;
    for (const tour of tours) {
      west = Math.min(west, tour.meeting_point.lon);
      east = Math.max(east, tour.meeting_point.lon);
      south = Math.min(south, tour.meeting_point.lat);
      north = Math.max(north, tour.meeting_point.lat);
    }
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 48, maxZoom: 11, animate: !reducedMotion },
    );
  }, [map, data, tours, reducedMotion]);

  useEffect(() => {
    if (!map) return;
    const onClick = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === 'string') onPick(id);
    };
    map.on('click', LAYER, onClick);
    return () => {
      map.off('click', LAYER, onClick);
    };
  }, [map, onPick]);

  return null;
}

/** The meeting points of the public tours; the list next to it carries the same information. */
export function TourMap({
  tours,
  onPick,
  label,
  hint,
}: {
  tours: readonly Tour[];
  onPick: (id: string) => void;
  label: string;
  hint: string;
}) {
  return (
    <div className="h-80" role="region" aria-label={label}>
      <MapView>
        <Points tours={tours} onPick={onPick} />
      </MapView>
      <p className="mt-1 text-sm text-text-muted">{hint}</p>
    </div>
  );
}
