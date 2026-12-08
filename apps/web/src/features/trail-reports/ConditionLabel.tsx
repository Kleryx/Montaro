'use client';

import { useTranslations } from 'next-intl';

import type { Condition } from './api';

/** One glyph per condition; the text always carries the meaning, the glyph only helps scanning. */
const ICONS: Record<Condition, string> = {
  good: '✓',
  snow: '❄',
  ice: '◇',
  mud: '≈',
  fallen_trees: '⌇',
  damaged_marking: '▱',
  water_source_dry: '○',
  water_source_ok: '●',
  high_water: '〰',
  rockfall: '▲',
  closed: '⊘',
};

export function conditionIcon(condition: Condition): string {
  return ICONS[condition];
}

/** A condition as icon plus text (never colour alone). */
export function ConditionLabel({ condition }: { condition: Condition }) {
  const t = useTranslations('trail-reports');
  return (
    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2 py-1 text-sm text-text">
      <span aria-hidden="true">{ICONS[condition]}</span>
      <span>{t(`conditions.${condition}`)}</span>
    </span>
  );
}
