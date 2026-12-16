'use client';

import { ChevronDownIcon, DownloadIcon, PrinterIcon, RouteIcon, buttonVariants } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { API_URL } from '@/lib/api';
import { AddToCollectionButton } from '@/features/collections/AddToCollectionButton';
import { SendToDeviceButton } from '@/features/device-send/SendToDeviceButton';
import { FlyoverButton } from '@/features/map-flyover/FlyoverButton';
import { SaveTrailButton } from '@/features/saved-trails/SaveTrailButton';
import { ReportButton } from '@/features/trail-reports/ReportButton';
import { CompareBar } from '@/features/trail-compare/CompareBar';
import { CompareToggle } from '@/features/trail-compare/CompareToggle';
import { ShareOnward } from '@/features/community/share/ShareOnward';
import { Link } from '@/i18n/navigation';

import type { TrailDetail } from './api';
import { useTrailPage } from './context';

/**
 * The rarer actions behind one button, so the top of the page stays short. Closes on a click
 * outside it (not inside a dialog it opened), on Escape and once an action is chosen.
 */
function MoreActions({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || ref.current?.contains(target) || target.closest('[role="dialog"]')) return;
      setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className={buttonVariants({ variant: 'secondary' })}
      >
        <MoreIcon />
        {label}
        <span className={`transition-transform ${open ? 'rotate-180' : ''}`}>
          <ChevronDownIcon />
        </span>
      </button>
      {/* Kept mounted while closed, so a dialog opened from it stays open. */}
      <div
        id={menuId}
        hidden={!open}
        onClick={(event) => {
          if ((event.target as Element).closest('button, a')) setOpen(false);
        }}
        className="absolute left-0 z-20 mt-2 w-max max-w-[90vw] flex-col items-stretch gap-1.5 rounded-card border border-border bg-surface p-2 shadow-lg [&:not([hidden])]:flex [&_a]:w-full [&_a]:justify-start [&_button]:w-full [&_button]:justify-start"
      >
        {children}
      </div>
    </div>
  );
}

function MoreIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  );
}

/** Under the numbers: "Plan from here" first, then save, GPX and the 3D preview; the rest under "More". */
export function TrailActions({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const { direction } = useTrailPage();
  const slug = encodeURIComponent(trail.slug);
  const button = buttonVariants({ variant: 'secondary' });
  return (
    <nav aria-label={t('actions.label')} className="flex flex-wrap items-center gap-2">
      <Link
        href={`/plan?from_trail=${slug}`}
        className={`${buttonVariants({ variant: 'primary' })} w-full sm:w-auto`}
      >
        <RouteIcon />
        {t('actions.plan')}
      </Link>
      <SaveTrailButton trail={trail} />
      <ShareOnward place={{ kind: 'trail', id: trail.id, name: trail.name }} />
      <a href={`${API_URL}/api/v1/trails/${slug}/gpx?direction=${direction}`} className={button}>
        <DownloadIcon />
        {t('actions.gpx')}
      </a>
      <FlyoverButton trail={trail} />
      <CompareToggle slug={trail.slug} name={trail.name} />
      <CompareBar />
      <MoreActions label={t('actions.more')}>
        <Link href={`/trails/${slug}/print`} className={button}>
          <PrinterIcon />
          {t('actions.print')}
        </Link>
        <AddToCollectionButton trail={trail} />
        <SendToDeviceButton trail={trail} />
        <ReportButton trail={trail} />
      </MoreActions>
    </nav>
  );
}
