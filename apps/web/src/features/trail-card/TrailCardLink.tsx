'use client';

import { Button, CardIcon, Dialog } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import type { TrailDetail } from '@/features/trail-page/api';

import { TrailCardPreview } from './TrailCardPreview';

/**
 * "Printable card" on the trail page: opens a dialog with the card and the print button. The page
 * `/trails/[slug]/card` stays for printing and for a direct link. The card (and its map) is made
 * only while the dialog is open.
 */
export function TrailCardLink({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-card');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <CardIcon />
        {t('link')}
      </Button>
      <Dialog
        size="xl"
        open={open}
        onOpenChange={setOpen}
        title={t('dialog.title', { name: trail.name })}
        description={t('hint')}
        closeLabel={t('dialog.close')}
      >
        <div className="flex flex-col items-start gap-3">
          <TrailCardPreview trail={trail} />
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => window.print()}>{t('print')}</Button>
            <Link
              href={`/trails/${encodeURIComponent(trail.slug)}/card`}
              className="inline-flex min-h-11 items-center underline"
            >
              {t('dialog.openPage')}
            </Link>
          </div>
        </div>
      </Dialog>
    </>
  );
}
