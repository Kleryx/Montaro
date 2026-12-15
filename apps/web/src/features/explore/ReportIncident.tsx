'use client';

import { Button, Sheet, type SheetSnap } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useGlassTone } from '@/components/glass';
import { HazardForm, HazardIcon, HazardMapPicker, HazardPickProvider } from '@/features/hazards';

/**
 * „Raportează un incident” on the explore map (#1295): a bear, rockfall, flooding, a fallen tree…
 * The report form opens in a panel next to the map, so the place can be chosen with a click on it.
 * Reports stay community reports, shown as unverified; sending one needs an account (the API says
 * 401 and the form shows it).
 */
export function ReportIncident({ leftInset, hidden }: { leftInset: number; hidden: boolean }) {
  const t = useTranslations('hazards');
  const tone = useGlassTone();
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>(90);

  return (
    <HazardPickProvider>
      <HazardMapPicker />
      {!hidden && !open ? (
        <div
          className="absolute bottom-[96px] left-3 z-10 md:bottom-6"
          style={leftInset ? { left: `${leftInset + 12}px` } : undefined}
        >
          <Button
            variant="glass"
            tone={tone}
            className="h-12 gap-2 whitespace-nowrap pl-2"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <HazardIcon type="other" size={32} />
            {t('explore.open')}
          </Button>
        </div>
      ) : null}
      <Sheet
        title={t('form.title')}
        open={open}
        onOpenChange={setOpen}
        snap={snap}
        onSnapChange={setSnap}
        expandLabel={t('explore.expand')}
        collapseLabel={t('explore.collapse')}
        closeLabel={t('explore.close')}
      >
        {/* After sending, the panel stays open so the confirmation can be read. */}
        <HazardForm onCancel={() => setOpen(false)} />
      </Sheet>
    </HazardPickProvider>
  );
}
