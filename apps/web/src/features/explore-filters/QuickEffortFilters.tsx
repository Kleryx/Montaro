'use client';

import { FilterChip } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { EFFORTS } from './filters';
import { useTrailFilters } from './useTrailFilters';

/**
 * The colour of each effort level, from easy to hard, on the steps icon of the chip (#1270): the
 * edge of the chip stays neutral. The label and the steps carry the meaning, not the colour.
 */
export const EFFORT_ICON_COLORS: Record<(typeof EFFORTS)[number], string> = {
  1: 'text-[#2E7D32]',
  2: 'text-[#C99700]',
  3: 'text-[#BF4A00]',
  4: 'text-[#B3261E]',
};

/** A chosen effort chip: a thicker spruce edge, a tinted surface and a tick, besides `aria-pressed`. */
export const EFFORT_CHIP_ON = 'border-2 border-brand bg-surface-muted font-semibold text-text';
export const EFFORT_CHIP_OFF = 'border border-border-strong bg-surface text-text';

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
            levelClassName={EFFORT_ICON_COLORS[level]}
            selected={selected}
            onSelectedChange={(next) =>
              setFilters({
                effort: next
                  ? [...filters.effort, level].sort((a, b) => a - b)
                  : filters.effort.filter((value) => value !== level),
              })
            }
            className={`shrink-0 ${selected ? EFFORT_CHIP_ON : EFFORT_CHIP_OFF}`}
          />
        );
      })}
    </div>
  );
}
