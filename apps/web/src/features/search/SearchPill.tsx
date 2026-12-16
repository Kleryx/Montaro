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
      strokeWidth="1.9"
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
      className="group flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus:outline-none focus-visible:outline-none"
    >
      <span className="mt-search-pill mt-ring flex size-8 items-center justify-center rounded-full group-focus-visible:ring-2 group-focus-visible:ring-current">
        <MagnifierIcon size={18} />
      </span>
    </button>
  );
}
