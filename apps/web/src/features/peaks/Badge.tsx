import { useId } from 'react';

import type { AchievementTier } from './api';

const TIER_COLORS: Record<AchievementTier, { light: string; dark: string }> = {
  bronze: { light: '#E8B38A', dark: '#A25E2F' },
  silver: { light: '#EEF1F6', dark: '#8B95A8' },
  gold: { light: '#F8DB7A', dark: '#C48A0E' },
  platinum: { light: '#D8F3F8', dark: '#4A9FB5' },
  diamond: { light: '#C9E4FF', dark: '#2F6FD0' },
  special: { light: '#CFC2F7', dark: '#6A4CC6' },
};
const LOCKED = { light: '#ECEEF1', dark: '#B4BAC3' };

/** One simple 24x24 glyph per group of achievements. */
const GLYPHS: Record<string, string> = {
  peaks: 'M3 19 9 8l4 6 3-4 5 9Z',
  repeat: 'M5 12a7 7 0 0 1 12-5M19 4v4h-4M19 12a7 7 0 0 1-12 5M5 20v-4h4',
  altitude: 'M12 4 6 11h4v9h4v-9h4Z',
  specific: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  massifs: 'M2 19 8 9l4 6 4-8 6 12Z',
  distance: 'M4 19c0-7 8-5 8-10s8-1 8-5',
  ascent: 'M4 20h5v-5h5v-5h5V5',
  activities: 'M6 4v17M6 5h12l-3 4 3 4H6',
  seasons: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  streaks: 'M12 3c1 5 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 2 2 3-6Z',
  types: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 6l2 6-2 6-2-6Z',
  time: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2',
};

const RING_RADIUS = 44;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * The badge of one achievement: a disc in the tier colour with the glyph of its group and a ring
 * that fills with the progress. Locked badges are grey; nothing in it is a ranking.
 */
export function Badge({
  group,
  tier,
  progress,
  unlocked,
  label,
  size = 96,
}: {
  group: string;
  tier: AchievementTier;
  /** 0 to 1. */
  progress: number;
  unlocked: boolean;
  label: string;
  size?: number;
}) {
  const id = useId();
  const colors = unlocked ? TIER_COLORS[tier] : LOCKED;
  const ratio = Math.min(1, Math.max(0, progress));
  const glyph = GLYPHS[group] ?? GLYPHS.peaks;
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className="shrink-0"
    >
      <defs>
        <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={colors.light} />
          <stop offset="1" stopColor={colors.dark} />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r={RING_RADIUS} fill="none" stroke="#D5D9DF" strokeWidth="5" />
      <circle
        cx="50"
        cy="50"
        r={RING_RADIUS}
        fill="none"
        stroke={unlocked ? colors.dark : '#7C8696'}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${RING_LENGTH * ratio} ${RING_LENGTH}`}
        transform="rotate(-90 50 50)"
      />
      <circle cx="50" cy="50" r="35" fill={`url(#${id}-fill)`} />
      <circle cx="50" cy="50" r="35" fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="2" />
      <g
        transform="translate(30 30) scale(1.67)"
        fill={unlocked ? '#FFFFFF' : 'none'}
        fillOpacity={unlocked ? 0.28 : 0}
        stroke={unlocked ? '#FFFFFF' : '#6B7280'}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={glyph} />
      </g>
    </svg>
  );
}
