'use client';

import type { MapGeoJSONFeature } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { useMapClick } from '@/features/map';
import { WATER_CATEGORIES } from '../groups';

interface WaterPoint {
  category: string;
  name: string | null;
}

/**
 * The card shown when a spring or a drinking water point is clicked (#716). Montaro only shows what
 * OpenStreetMap says; it never checks the water, so the card says so and never calls a source safe.
 */
export function WaterPointNote({ enabled }: { enabled: boolean }) {
  const t = useTranslations('map-layers');
  const [selected, setSelected] = useState<WaterPoint | null>(null);

  useEffect(() => {
    if (!enabled) setSelected(null);
  }, [enabled]);

  useMapClick(enabled ? ['pois'] : [], (event) => {
    const feature = event.features?.[0] as MapGeoJSONFeature | undefined;
    const category = feature?.properties?.category as string | undefined;
    if (!category || !WATER_CATEGORIES.includes(category)) return;
    const name = feature?.properties?.name;
    setSelected({ category, name: typeof name === 'string' && name !== '' ? name : null });
  });

  if (!selected) return null;
  return (
    <section
      aria-label={t('water.selected')}
      className="fixed bottom-4 left-4 z-40 flex w-[calc(100vw-2rem)] flex-col gap-2 rounded-control bg-surface p-3 text-text shadow-raised md:w-80"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">
            {selected.name ?? t(`poi.${selected.category}`)}
          </h3>
          <p className="text-xs text-text-muted">{t(`poi.${selected.category}`)}</p>
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="min-h-11 px-2 text-sm underline underline-offset-4"
        >
          {t('water.close')}
        </button>
      </div>
      <p className="text-sm">{t('water.notVerified')}</p>
      <p className="text-xs text-text-muted">{t('water.source')}</p>
    </section>
  );
}
