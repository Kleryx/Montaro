'use client';

import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import './compare-bar.css';
import { clearCompare, MIN_COMPARE, useCompareSelection, useLimitNotice } from './selection';

/** The floating "Compare (n)" button: shown with two or more trails chosen. */
export function CompareBar() {
  const t = useTranslations('trail-compare');
  const slugs = useCompareSelection();
  const limit = useLimitNotice();
  if (slugs.length < MIN_COMPARE && !limit) return null;
  return (
    <div
      role="region"
      aria-label={t('bar.region')}
      className="compare-bar pointer-events-auto fixed bottom-24 left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-2 md:bottom-6"
    >
      {limit ? (
        <p role="status" className="rounded-md bg-surface px-3 py-2 text-sm text-text shadow-lg">
          {t('toggle.limit')}
        </p>
      ) : null}
      {slugs.length >= MIN_COMPARE ? (
        <div className="flex items-center gap-2 rounded-full bg-surface p-1 text-text shadow-lg">
          <Link
            href={`/compare?slugs=${slugs.map(encodeURIComponent).join(',')}`}
            aria-label={t('bar.openAria', { count: slugs.length })}
            className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            {t('bar.open', { count: slugs.length })}
          </Link>
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex min-h-11 min-w-11 items-center rounded-full px-4 text-sm font-medium underline"
          >
            {t('bar.clear')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
