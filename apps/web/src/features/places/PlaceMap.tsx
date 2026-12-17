'use client';

import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { MapView, useMap } from '@/features/map';
import { TerrainToggle } from '@/features/map-terrain/TerrainToggle';

const ZOOM = 14;

/**
 * Centers the map on the place and marks it. The mark is a DOM marker, not a map layer, so it stays
 * on the ground and in sight with the 3D relief too (a circle layer sank under the terrain).
 */
function PlaceMarker({ lon, lat }: { lon: number; lat: number }) {
  const { map, reducedMotion } = useMap();
  useEffect(() => {
    if (!map) return;
    let marker: { remove: () => void } | null = null;
    let cancelled = false;
    void import('maplibre-gl').then(({ Marker }) => {
      if (cancelled) return;
      const element = document.createElement('div');
      element.setAttribute('aria-hidden', 'true');
      element.style.cssText =
        'width:22px;height:22px;border-radius:9999px;background:#b3261e;' +
        'border:3px solid #fff;box-shadow:0 0 0 1.5px #1b1b1b,0 2px 6px rgba(0,0,0,.45);';
      marker = new Marker({ element, opacityWhenCovered: '1' }).setLngLat([lon, lat]).addTo(map);
    });
    return () => {
      cancelled = true;
      marker?.remove();
    };
  }, [map, lon, lat]);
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
        <MapView controls={<TerrainToggle glass />}>
          <PlaceMarker lon={lon} lat={lat} />
        </MapView>
      </div>
      <p className="text-sm text-text-muted">{t('map.hint')}</p>
    </section>
  );
}
