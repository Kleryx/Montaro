'use client';

import { useTranslations } from 'next-intl';

import { toggleCompare, useCompareSelection } from './selection';

/**
 * The "Compare" option of a trail card. It stays above the card's full-size link.
 * `compact`: 32 px tall, so it fits inside the padding of a list card (#1273); an invisible strip
 * above and below keeps the touch target 44 px tall.
 */
export function CompareToggle({
  slug,
  name,
  compact = false,
}: {
  slug: string;
  name: string;
  compact?: boolean;
}) {
  const t = useTranslations('trail-compare');
  const selected = useCompareSelection().includes(slug);
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={t('toggle.aria', { name })}
      onClick={() => toggleCompare(slug)}
      className={`relative z-10 inline-flex min-w-11 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${
        compact ? "h-8 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']" : 'min-h-11'
      } ${selected ? 'border-current bg-white/10' : 'border-border'}`}
    >
      <span aria-hidden="true">{selected ? '✓' : '+'}</span>
      {t('toggle.label')}
    </button>
  );
}
