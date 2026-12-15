'use client';

import { Button, Sheet, type SheetSnap } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

import { AvalancheLayer } from './avalanche/AvalancheLayer';
import { HutStatusLayer } from './huts/HutStatusLayer';
import { PhotosLayer } from './photos/PhotosLayer';
import { WaterPointNote } from './water/WaterPointNote';
import { SunShadowLayer, useDaylight, useSunShadow } from '@/features/map-terrain';
import { useFilterText } from './Legend';
import { LayersPanel, type PanelTab } from './LayersPanel';
import { useSharedLayerChoices } from './LayerChoicesProvider';
import { useSnow } from './snow/useSnow';
import { useWeather } from './weather/useWeather';

function LegendIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="4" height="4" rx="0.5" />
      <rect x="3" y="10" width="4" height="4" rx="0.5" />
      <rect x="3" y="16" width="4" height="4" rx="0.5" />
      <path d="M10 6h11M10 12h11M10 18h11" />
    </svg>
  );
}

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
 * `icon`: icon-only buttons for the white map-button column of `MapView glass` (/explore): layers,
 * then the legend, which opens the same panel on its legend tab.
 */
export function MapLayers({ icon = false }: { icon?: boolean } = {}) {
  const t = useTranslations('map-layers');
  const layers = useSharedLayerChoices();
  const filterText = useFilterText();
  // Here and not in the panel, so the weather layer stays on the map when the panel closes.
  const weather = useWeather();
  const snow = useSnow();
  const shadow = useSunShadow();
  const daylight = useDaylight();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>('layers');
  const [snap, setSnap] = useState<SheetSnap>(50);
  const openOn = (next: PanelTab) => {
    // The same button again closes the panel; the other one switches the tab.
    if (open && tab === next) {
      setOpen(false);
      return;
    }
    setTab(next);
    setOpen(true);
  };
  const iconButton = (which: PanelTab, label: string, glyph: ReactNode) => {
    const pressed = open && tab === which;
    // A symbol filter is on: a dot on the legend button and the words in its name, so it is not forgotten.
    const filtered = which === 'legend' && layers.symbolFilter.active;
    const name = filtered ? `${label} (${filterText.legendActive})` : label;
    return (
      <button
        type="button"
        aria-label={name}
        title={name}
        aria-haspopup="dialog"
        aria-expanded={pressed}
        onClick={() => openOn(which)}
        className={`mt-press relative inline-flex size-12 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
          pressed ? 'bg-brand text-on-brand' : 'text-text hover:bg-surface-muted'
        }`}
      >
        {glyph}
        {filtered ? (
          <span
            aria-hidden="true"
            className="absolute right-2 top-2 size-2.5 rounded-full bg-accent ring-2 ring-surface"
          />
        ) : null}
      </button>
    );
  };

  return (
    <>
      <SunShadowLayer state={shadow} />
      <HutStatusLayer onlyOpen={false} hiddenCategories={layers.hiddenPoiCategories} />
      <WaterPointNote enabled={layers.isShown('pois')} />
      {/* The layers panel closes when a photo opens, so the photo is not left under it. */}
      <PhotosLayer enabled={layers.isShown('photos')} onPhotoOpen={() => setOpen(false)} />
      <AvalancheLayer enabled={layers.basemap === 'winter'} />
      {icon ? (
        <>
          {iconButton('layers', t('open'), <LayersIcon />)}
          {iconButton('legend', t('legend.open'), <LegendIcon />)}
        </>
      ) : (
        <Button
          variant="secondary"
          className="shadow-sm"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            setTab('layers');
            setOpen(true);
          }}
        >
          {t('open')}
          {layers.symbolFilter.active ? ` (${filterText.legendActive})` : ''}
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
          daylight={icon ? daylight : undefined}
          tab={tab}
          onTabChange={setTab}
        />
      </Sheet>
    </>
  );
}
