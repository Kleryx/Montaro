'use client';

import { Button, Dialog, NoteIcon } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';

import { OsmNoteForm } from './OsmNoteForm';

/**
 * „Raportează o greșeală pe hartă”: a dialog that sends a public, anonymous note to
 * OpenStreetMap about this trail (a missing path, a wrong name).
 */
export function OsmNoteButton({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('osm-note');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <NoteIcon />
        {t('button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t('title')} closeLabel={t('close')}>
        {open ? <OsmNoteForm trail={trail} /> : null}
      </Dialog>
    </>
  );
}
