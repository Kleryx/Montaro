'use client';

import { Button, Dialog, FlagIcon, Tooltip } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { ReportForm } from './ReportForm';

/** „Raportează condițiile”: opens the report form; signed-out visitors are sent to log in first. */
export function ReportButton({
  trail,
  iconOnly = false,
}: {
  trail: TrailDetail;
  /** A round icon button with the label in a tooltip (needs a `TooltipProvider` above). */
  iconOnly?: boolean;
}) {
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
      {iconOnly ? (
        <Tooltip content={t('button')}>
          <button
            type="button"
            aria-label={t('button')}
            disabled={status === 'loading'}
            onClick={onOpen}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50"
          >
            <FlagIcon />
          </button>
        </Tooltip>
      ) : (
        <Button variant="secondary" disabled={status === 'loading'} onClick={onOpen}>
          <FlagIcon />
          {t('button')}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen} title={t('form.title')} closeLabel={t('close')}>
        {open ? <ReportForm slug={trail.slug} onClose={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
}
