'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname, useRouter } from '@/i18n/navigation';

import './compare-bar.css';
import { clearCompare, MIN_COMPARE, useCompareSelection, useLimitNotice } from './selection';

/**
 * The floating bar of the comparison. With one trail chosen it says so and leads to `/compare`,
 * where a second one can be added (#1421); from two on it is the "Compare (n)" button.
 */
export function CompareBar() {
  const t = useTranslations('trail-compare');
  const router = useRouter();
  const pathname = usePathname();
  const slugs = useCompareSelection();
  const limit = useLimitNotice();
  if (slugs.length === 0 && !limit) return null;
  const ready = slugs.length >= MIN_COMPARE;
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
      {slugs.length > 0 ? (
        <div className="flex items-center gap-2 rounded-full bg-surface p-1 text-text shadow-lg">
          <Link
            href={`/compare?slugs=${slugs.map(encodeURIComponent).join(',')}`}
            aria-label={ready ? t('bar.openAria', { count: slugs.length }) : t('bar.addAria')}
            onClick={(event) => {
              // Plain clicks carry the Explore query and map hash along, so "Back to explore"
              // can restore the same map and filters (#826); modified clicks keep the plain link.
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              if (event.button !== 0 || pathname !== '/explore') return;
              event.preventDefault();
              const from = `${pathname}${window.location.search}${window.location.hash}`;
              router.push(
                `/compare?slugs=${slugs.map(encodeURIComponent).join(',')}&from=${encodeURIComponent(from)}`,
              );
            }}
            className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-on-brand shadow-sm transition duration-150 hover:bg-brand/85 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:scale-[0.97] motion-safe:hover:-translate-y-px motion-reduce:transition-none"
          >
            {ready ? t('bar.open', { count: slugs.length }) : t('bar.add')}
          </Link>
          <button
            type="button"
            onClick={clearCompare}
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center rounded-full px-4 text-sm font-medium underline underline-offset-2 transition-colors duration-150 hover:bg-surface-muted hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-border motion-reduce:transition-none"
          >
            {t('bar.clear')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
