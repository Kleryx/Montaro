'use client';

import { FilterChip } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { EFFORTS } from './filters';
import { useTrailFilters } from './useTrailFilters';

/**
 * The effort levels as chips with rising steps (easy = 1 step, very hard = 4), inside the white
 * search block of Explore; they read and write `effort` in the URL.
 */
export function QuickEffortFilters() {
  const t = useTranslations('explore-filters');
  const { filters, setFilters } = useTrailFilters();
  return (
    <div role="group" aria-label={t('quick.label')} className="flex w-max gap-1.5">
      {EFFORTS.map((level) => {
        const selected = filters.effort.includes(level);
        return (
          <FilterChip
            key={level}
            level={level}
            label={t(`quick.effort.${level}`)}
            selected={selected}
            onSelectedChange={(next) =>
              setFilters({
                effort: next
                  ? [...filters.effort, level].sort((a, b) => a - b)
                  : filters.effort.filter((value) => value !== level),
              })
            }
            className="shrink-0"
          />
        );
      })}
    </div>
  );
}
