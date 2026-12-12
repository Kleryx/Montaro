'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import './search.css';
import { useSearchPalette } from './SearchPaletteProvider';

const ROTATE_MS = 4200;

function MagnifierIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

/** `⌘K` on Apple devices, `Ctrl K` elsewhere; known only in the browser. */
function useShortcutLabel(): string {
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent));
  }, []);
  return mac ? '⌘K' : 'Ctrl K';
}

/** Rotates between the two hints; with reduced motion it stays on the first. */
function useRotatingHint(): number {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setIndex((current) => (current + 1) % 2), ROTATE_MS);
    return () => clearInterval(timer);
  }, []);
  return index;
}

/**
 * The search pill in the middle of the header (desktop): glass, a ring that turns slowly, a hint
 * that changes, and the shortcut. A click opens the search palette.
 */
export function SearchPill() {
  const t = useTranslations('search');
  const { openPalette } = useSearchPalette();
  const shortcut = useShortcutLabel();
  const hint = useRotatingHint();
  return (
    <button
      type="button"
      onClick={openPalette}
      aria-label={t('pill.label')}
      aria-keyshortcuts="Control+K Meta+K"
      aria-haspopup="dialog"
      className="mt-search-pill mt-ring flex min-h-11 w-full max-w-lg items-center gap-3 rounded-full px-4 text-start text-[15px] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current/70"
    >
      <MagnifierIcon />
      <span aria-hidden="true" className="relative h-6 min-w-0 flex-1 overflow-hidden">
        <span key={hint} className="mt-search-hint absolute inset-0 truncate leading-6">
          {hint === 0 ? t('pill.one') : t('pill.two')}
        </span>
      </span>
      <kbd
        aria-hidden="true"
        className="shrink-0 rounded-md border border-white/25 bg-white/10 px-1.5 py-0.5 font-sans text-xs font-semibold"
      >
        {shortcut}
      </kbd>
    </button>
  );
}

/** The magnifier button of the header on phones and tablets, with the same animated ring. */
export function SearchIconButton() {
  const t = useTranslations('search');
  const { openPalette } = useSearchPalette();
  return (
    <button
      type="button"
      onClick={openPalette}
      aria-label={t('pill.open')}
      aria-keyshortcuts="Control+K Meta+K"
      aria-haspopup="dialog"
      className="mt-search-pill mt-ring flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current/70"
    >
      <MagnifierIcon size={20} />
    </button>
  );
}
