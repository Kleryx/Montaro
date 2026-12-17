'use client';

import { useLocale } from 'next-intl';

import type { Copy } from './copy';
import type { Tour } from './schemas';

/** Same colours as the effort filter of the trails (green, amber, orange-red). */
const DIFFICULTY_LEVEL: Record<Tour['difficulty'], 1 | 2 | 3> = {
  easy: 1,
  moderate: 2,
  demanding: 3,
};
const DIFFICULTY_COLOR: Record<Tour['difficulty'], string> = {
  easy: 'text-[#2E7D32]',
  moderate: 'text-[#C99700]',
  demanding: 'text-[#B3261E]',
};
const BAR_HEIGHTS = [6, 10, 14] as const;

/** The difficulty the guide declared, as rising signal bars in its colour, with its name. */
export function DifficultyBars({ c, difficulty }: { c: Copy; difficulty: Tour['difficulty'] }) {
  const level = DIFFICULTY_LEVEL[difficulty];
  return (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <span
        aria-hidden="true"
        className={`inline-flex h-[14px] items-end gap-0.5 ${DIFFICULTY_COLOR[difficulty]}`}
      >
        {BAR_HEIGHTS.map((height, index) => (
          <span
            key={height}
            className={`w-[3px] rounded-[1px] bg-current ${index < level ? '' : 'opacity-25'}`}
            style={{ height }}
          />
        ))}
      </span>
      {c.difficulty[difficulty]}
      <span className="sr-only"> ({c.difficultyNote})</span>
    </span>
  );
}

/** Whole days from today to the day of the tour, by the calendar, not by 24-hour spans. */
function daysUntil(iso: string): number {
  const start = new Date(iso);
  const today = new Date();
  const a = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86_400_000);
}

/** "azi", "mâine", "peste 7 zile" (or "acum 2 zile" for a past tour). */
export function useDaysUntil() {
  const locale = useLocale();
  return (iso: string) =>
    new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(daysUntil(iso), 'day');
}

type Badge = 'open' | 'full' | 'draft' | 'cancelled' | 'hidden';
// Fixed colours: the app's theme has no Tailwind palette (emerald, amber, rose), so those
// classes produced nothing.
const BADGE_TONE: Record<Badge, string> = {
  open: 'bg-[#2E7D32] text-white',
  full: 'bg-[#C99700] text-white',
  draft: 'bg-surface-muted text-text',
  cancelled: 'bg-[#B3261E] text-white',
  hidden: 'bg-surface-muted text-text-muted',
};

function badgeOf(tour: Tour): Badge {
  if (tour.status !== 'published') return tour.status;
  return tour.seats_left > 0 ? 'open' : 'full';
}

/** Where the tour stands: open for requests, full, draft, cancelled or hidden by moderation. */
export function StatusBadge({ c, tour, className = '' }: { c: Copy; tour: Tour; className?: string }) {
  const badge = badgeOf(tour);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm ${BADGE_TONE[badge]} ${className}`}
    >
      {badge === 'open' ? (
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      ) : null}
      {c.badge[badge]}
    </span>
  );
}

/** "5/12" with a bar of seats: confirmed ones filled, free ones empty. */
export function SeatsMeter({ c, tour }: { c: Copy; tour: Tour }) {
  const taken = Math.min(tour.participant_count, tour.capacity);
  const segments = tour.capacity <= 20;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums">
          {taken}
          <span className="text-text-muted">/{tour.capacity}</span>
        </span>
        <span className="text-sm text-text-muted">
          {c.detail.confirmedSeats} · {c.detail.free(tour.seats_left)}
        </span>
      </p>
      {segments ? (
        <div aria-hidden="true" className="flex gap-1">
          {Array.from({ length: tour.capacity }, (_, index) => (
            <span
              key={index}
              className={`h-2 flex-1 rounded-full ${index < taken ? 'bg-brand' : 'bg-border'}`}
            />
          ))}
        </div>
      ) : (
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: `${(taken / Math.max(tour.capacity, 1)) * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
