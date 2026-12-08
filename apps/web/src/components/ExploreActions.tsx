'use client';

import type { ThemePreference } from '@montaro/tokens';
import { GlassSurface, IconButton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { useMediaQuery } from '@/features/explore/useMediaQuery';

import { useGlassTone } from './glass';
import { HeaderActions } from './HeaderActions';

function MenuIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

/**
 * The header actions on the full-screen Explore map: a clear-glass pill in the top-right corner.
 * Below 1280 px they fold into one glass menu button, so the search keeps its width.
 */
export function ExploreActions({ theme }: { theme: ThemePreference }) {
  const t = useTranslations('common');
  const tone = useGlassTone();
  const wide = useMediaQuery('(min-width: 1280px)', true);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const menuRef = useRef<HTMLDivElement>(null);

  // Escape closes the menu while focus is in it (popovers opened from it handle their own Escape),
  // and focus goes back to the menu button.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const menu = menuRef.current;
      if (event.key !== 'Escape' || !menu?.contains(document.activeElement)) return;
      event.preventDefault();
      setOpen(false);
      menu.querySelector('button')?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (wide) {
    return (
      <GlassSurface tone={tone} className="fixed top-4 right-4 z-30 h-[52px] px-1.5">
        <div className="flex h-full items-center">
          <HeaderActions theme={theme} />
        </div>
      </GlassSurface>
    );
  }

  return (
    <div ref={menuRef} className="fixed top-4 right-4 z-30 flex flex-col items-end gap-2">
      <IconButton
        variant="glass"
        tone={tone}
        label={t('nav.menu')}
        icon={<MenuIcon />}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="size-[52px]"
      />
      <GlassSurface
        id={panelId}
        tone={tone}
        variant="sheet"
        hidden={!open}
        className="rounded-3xl p-1.5"
      >
        <HeaderActions theme={theme} />
      </GlassSurface>
    </div>
  );
}
