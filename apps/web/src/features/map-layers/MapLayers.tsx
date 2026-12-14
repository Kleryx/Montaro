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
import { useSharedLayerChoices } from './LayerChoicesProvider';
import { useSnow } from './snow/useSnow';
import { useWeather } from './weather/useWeather';

function LayersIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  );
}

/**
 * The „Straturi” button and its panel: a bottom sheet on small screens, a side panel on large ones.
 * `icon`: an icon-only button for the white map-button column of `MapView glass` (/explore).
 */
export function MapLayers({ icon = false }: { icon?: boolean } = {}) {
  const t = useTranslations('map-layers');
  const layers = useSharedLayerChoices();
  // Here and not in the panel, so the weather layer stays on the map when the panel closes.
  const weather = useWeather();
  const snow = useSnow();
  const shadow = useSunShadow();
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>(50);

  return (
    <>
      <SunShadowLayer state={shadow} />
      <HutStatusLayer onlyOpen={false} hiddenCategories={layers.hiddenPoiCategories} />
      <WaterPointNote enabled={layers.isShown('pois')} />
      <TrailHeatLayer enabled={layers.isShown('trail_heat')} />
      {/* The layers panel closes when a photo opens, so the photo is not left under it. */}
      <PhotosLayer enabled={layers.isShown('photos')} onPhotoOpen={() => setOpen(false)} />
      <AvalancheLayer enabled={layers.basemap === 'winter'} />
      {icon ? (
        <button
          type="button"
          aria-label={t('open')}
          title={t('open')}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={`mt-press inline-flex size-12 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
            open ? 'bg-brand text-on-brand' : 'text-text hover:bg-surface-muted'
          }`}
        >
          <LayersIcon />
        </button>
      ) : (
        <Button
          variant="secondary"
          className="shadow-sm"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          {t('open')}
        </Button>
      )}
      <Sheet
        title={t('title')}
        open={open}
        onOpenChange={setOpen}
        snap={snap}
        onSnapChange={setSnap}
        expandLabel={t('expand')}
        collapseLabel={t('collapse')}
        closeLabel={t('close')}
        placementClassName={
          icon
            ? 'md:left-auto md:right-[76px] md:top-[68px] md:bottom-auto md:max-h-[calc(100vh-80px)] md:rounded-md md:border md:border-border md:shadow-raised'
            : 'md:left-auto md:right-0 md:border-r-0 md:border-l'
        }
      >
        <LayersPanel
          layers={layers}
          weather={weather}
          snow={snow}
          shadow={shadow}
        />
      </Sheet>
    </>
  );
}
