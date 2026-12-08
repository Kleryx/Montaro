'use client';

import { Button, Sheet, type SheetSnap } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { LayersPanel } from './LayersPanel';
import { useLayerChoices } from './useLayerChoices';

/** The „Straturi” button and its panel: a bottom sheet on small screens, a side panel on large ones. */
export function MapLayers() {
  const t = useTranslations('map-layers');
  const layers = useLayerChoices();
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>(50);

  return (
    <>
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
        <LayersPanel layers={layers} />
      </Sheet>
    </>
  );
}
