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
      className={`group/compare relative z-10 inline-flex min-w-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors duration-150 hover:border-brand hover:bg-brand hover:text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current active:bg-current/15 motion-reduce:transition-none ${
        compact ? "h-8 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']" : 'min-h-11'
      } ${selected ? 'border-current bg-white/10' : 'border-border'}`}
    >
      <span
        aria-hidden="true"
        className="inline-block transition-transform duration-150 group-hover/compare:scale-125 motion-reduce:transition-none"
      >
        {selected ? '✓' : '+'}
      </span>
      {t('toggle.label')}
    </button>
  );
}
