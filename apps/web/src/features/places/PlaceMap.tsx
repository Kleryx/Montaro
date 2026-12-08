'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { MapView, useMap, useMapLayer } from '@/features/map';

const ZOOM = 14;

/** Centers the map on the place and draws its point; the trails around come from the basemap. */
function PlaceMarker({ lon, lat }: { lon: number; lat: number }) {
  const { map, reducedMotion } = useMap();
  useMapLayer({
    id: 'place-point',
    source: {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [lon, lat] },
      },
    },
    layers: [
      {
        id: 'place-point-halo',
        type: 'circle',
        paint: { 'circle-radius': 13, 'circle-color': '#ffffff' },
      },
      {
        id: 'place-point-dot',
        type: 'circle',
        paint: {
          'circle-radius': 8,
          'circle-color': '#b3261e',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#1b1b1b',
        },
      },
    ],
    group: 'places',
  });
  useEffect(() => {
    map?.jumpTo({ center: [lon, lat], zoom: ZOOM });
  }, [map, lon, lat, reducedMotion]);
  return null;
}

export function PlaceMap({ lon, lat, name }: { lon: number; lat: number; name: string }) {
  const t = useTranslations('places');
  return (
    <section aria-label={`${t('map.title')}: ${name}`} className="flex flex-col gap-2">
      <div className="h-72 sm:h-96">
        <MapView>
          <PlaceMarker lon={lon} lat={lat} />
        </MapView>
      </div>
      <p className="text-sm text-text-muted">{t('map.hint')}</p>
    </section>
  );
}
