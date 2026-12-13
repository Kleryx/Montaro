'use client';

import { useTranslations } from 'next-intl';

import './search.css';
import { useSearchPalette } from './SearchPaletteProvider';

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

/** The magnifier button of the header (every width), with the animated ring. Opens the search palette. */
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
