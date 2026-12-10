'use client';

import { Button, Dialog, SignpostIcon } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';

import { MarkingReportForm } from './MarkingReportForm';

/**
 * „Raportează marcajul”: a dialog that sends a report about a missing or damaged trail marking
 * to the trail administrators, with the place, the date and then photos.
 */
export function MarkingReportButton({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('marking-reports');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <SignpostIcon />
        {t('button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t('title')} closeLabel={t('close')}>
        {open ? <MarkingReportForm trail={trail} onClose={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
}
