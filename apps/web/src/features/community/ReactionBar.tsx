'use client';

import { useTranslations } from 'next-intl';

import { REACTION_KINDS, type ReactionKind } from './schemas';

/** Themed reactions: a good walk, a summit, the forest, a heart. Each one is its own small drawing. */
const ICONS: Record<ReactionKind, string> = {
  walk: 'M13 4.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM9 21l2-6-2.5-2 1-5 3 2 2 2.5M11 8l-4 2M12 15l3 6',
  peak: 'm3 20 6.5-11 4 6.5L16 12l5 8z',
  forest: 'M12 3 6 12h3l-4 6h14l-4-6h3zM12 18v3',
  heart: 'M12 20s-7.5-4.8-7.5-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.6C19.5 15.2 12 20 12 20z',
};

export function ReactionIcon({
  kind,
  filled = false,
  solid = false,
  className = 'size-5',
}: {
  kind: ReactionKind;
  filled?: boolean;
  /** A fully filled shape (the like button), not the light fill of the reaction row. */
  solid?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill={filled ? 'currentColor' : 'none'}
      fillOpacity={filled && !solid ? 0.25 : undefined}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[kind]} />
    </svg>
  );
}

/**
 * One button per reaction with its count; the person's own is pressed. Tapping it again takes it
 * back, tapping another one replaces it.
 */
export function ReactionBar({
  counts,
  mine,
  pending,
  onChange,
  compact = false,
}: {
  counts: Record<string, number>;
  mine: ReactionKind | null;
  pending: boolean;
  onChange: (kind: ReactionKind | null) => void;
  compact?: boolean;
}) {
  const t = useTranslations('community');
  return (
    <div role="group" aria-label={t('reactions.label')} className="flex flex-wrap gap-1">
      {REACTION_KINDS.filter((kind) => !compact || kind === 'heart').map((kind) => {
        const pressed = mine === kind;
        const count = counts[kind] ?? 0;
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={pressed}
            disabled={pending}
            onClick={() => onChange(pressed ? null : kind)}
            className={`mt-press inline-flex items-center justify-center gap-1.5 rounded-full font-semibold tabular-nums ${
              compact
                ? 'min-h-9 min-w-9 px-2 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11'
                : 'min-h-11 min-w-11 px-3 text-sm'
            } focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60 ${
              pressed
                ? 'community-liked bg-accent/20'
                : 'text-text-muted hover:bg-surface-muted hover:text-text'
            }`}
          >
            <ReactionIcon kind={kind} filled={pressed} className={compact ? 'size-4' : 'size-5'} />
            <span className="sr-only">{t(`reactions.${kind}`)}</span>
            {count > 0 ? <span>{count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
