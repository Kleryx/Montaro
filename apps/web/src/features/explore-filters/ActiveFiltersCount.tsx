'use client';

import { useTranslations } from 'next-intl';

import { useTrailFilters } from './useTrailFilters';

/** A small badge with the number of active filters; nothing when there are none. */
export function ActiveFiltersCount() {
  const t = useTranslations('explore-filters');
  const { activeCount } = useTrailFilters();
  if (activeCount === 0) return null;
  return (
    <span
      role="status"
      aria-label={t('activeCount', { count: activeCount })}
      className="inline-flex min-w-6 items-center justify-center rounded-full bg-brand px-2 text-sm font-semibold text-on-brand"
    >
      <span aria-hidden="true">{activeCount}</span>
    </span>
  );
}
