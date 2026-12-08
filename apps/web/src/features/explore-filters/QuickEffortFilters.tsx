'use client';

import { FilterChip, type GlassTone } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { EFFORTS } from './filters';
import { useTrailFilters } from './useTrailFilters';

/** The effort levels as glass chips over the map; they read and write `effort` in the URL. */
export function QuickEffortFilters({ tone }: { tone: GlassTone }) {
  const t = useTranslations('explore-filters');
  const { filters, setFilters } = useTrailFilters();
  return (
    <div role="group" aria-label={t('quick.label')} className="flex w-max gap-2">
      {EFFORTS.map((level) => {
        const selected = filters.effort.includes(level);
        return (
          <FilterChip
            key={level}
            variant="glass"
            tone={tone}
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
