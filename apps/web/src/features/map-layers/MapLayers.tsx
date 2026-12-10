'use client';

import { Button, Sheet, type SheetSnap } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { AvalancheLayer } from './avalanche/AvalancheLayer';
import { HutStatusLayer } from './huts/HutStatusLayer';
import { PhotosLayer } from './photos/PhotosLayer';
import { TrailHeatLayer } from './trail-heat/TrailHeatLayer';
import { WaterPointNote } from './water/WaterPointNote';
import { SunShadowLayer, useSunShadow } from '@/features/map-terrain';
import { LayersPanel } from './LayersPanel';
import { useLayerChoices } from './useLayerChoices';
import { useSnow } from './snow/useSnow';
import { useWeather } from './weather/useWeather';

/** The „Straturi” button and its panel: a bottom sheet on small screens, a side panel on large ones. */
export function MapLayers() {
  const t = useTranslations('map-layers');
  const layers = useLayerChoices();
  // Here and not in the panel, so the weather layer stays on the map when the panel closes.
  const weather = useWeather();
  const snow = useSnow();
  const shadow = useSunShadow();
  const [onlyOpenHuts, setOnlyOpenHuts] = useState(false);
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>(50);

  return (
    <>
      <SunShadowLayer state={shadow} />
      <HutStatusLayer onlyOpen={onlyOpenHuts} hiddenCategories={layers.hiddenPoiCategories} />
      <WaterPointNote enabled={layers.isShown('pois')} />
      <TrailHeatLayer enabled={layers.isShown('trail_heat')} />
      <PhotosLayer enabled={layers.isShown('photos')} />
      <AvalancheLayer enabled={layers.basemap === 'winter'} />
      <Button
        variant="secondary"
        className="shadow-sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {t('open')}
      </Button>
      <Sheet
        title={t('title')}
        open={open}
        onOpenChange={setOpen}
        snap={snap}
        onSnapChange={setSnap}
        expandLabel={t('expand')}
        collapseLabel={t('collapse')}
        closeLabel={t('close')}
      >
        <LayersPanel
          layers={layers}
          weather={weather}
          snow={snow}
          shadow={shadow}
          onlyOpenHuts={onlyOpenHuts}
          setOnlyOpenHuts={setOnlyOpenHuts}
        />
      </Sheet>
    </>
  );
}
