'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { useNearTrails } from './NearTrails';

/**
 * "Trails near you" (#660). The location is asked for only on this click, never on load; the
 * trail row under the hero then shows the closest trails, and the page scrolls to it.
 */
export function NearMeButton({ className, icon }: { className?: string; icon?: ReactNode }) {
  const t = useTranslations('landing');
  const { state, locate } = useNearTrails();
  const busy = state.kind === 'locating' || state.kind === 'loading';

  const onClick = () => {
    locate();
    document.getElementById('landing-trails')?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <button type="button" onClick={onClick} aria-busy={busy} disabled={busy} className={className}>
      {icon}
      {busy ? t('hero.nearBusy') : t('hero.near')}
    </button>
  );
}
