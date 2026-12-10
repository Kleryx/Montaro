'use client';

import { Button, Dialog, FlagIcon } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { ReportForm } from './ReportForm';

/** „Raportează condițiile”: opens the report form; signed-out visitors are sent to log in first. */
export function ReportButton({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-reports');
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useSession();
  const [open, setOpen] = useState(false);

  function onOpen() {
    if (status === 'anonymous') {
      const here = `${pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(here)}`);
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <Button variant="secondary" disabled={status === 'loading'} onClick={onOpen}>
        <FlagIcon />
        {t('button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={t('form.title')} closeLabel={t('close')}>
        {open ? <ReportForm slug={trail.slug} onClose={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
}
