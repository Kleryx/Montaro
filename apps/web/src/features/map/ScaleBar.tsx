'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { useMap } from './MapContext';
import { scaleBar } from './scale';

/** Metric scale for the centre of the map. */
export function ScaleBar() {
  const t = useTranslations('map');
  const { map } = useMap();
  const [scale, setScale] = useState<{ meters: number; width: number } | null>(null);

  useEffect(() => {
    if (!map) return;
    const update = () => setScale(scaleBar(map.getCenter().lat, map.getZoom()));
    update();
    map.on('move', update);
    return () => {
      map.off('move', update);
    };
  }, [map]);

  if (!scale) return null;
  const label =
    scale.meters >= 1000
      ? t('scale.km', { value: scale.meters / 1000 })
      : t('scale.m', { value: scale.meters });
  return (
    <div
      data-testid="map-scale"
      className="border-x-2 border-b-2 border-text bg-surface/80 px-1 text-xs text-text"
      style={{ width: scale.width }}
    >
      {label}
    </div>
  );
}
