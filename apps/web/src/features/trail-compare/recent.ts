import { z } from 'zod';

import { type TrailSummary, trailSummarySchema } from '@/features/explore/api';

export const RECENT_KEY = 'montaro.compare.recent';
export const MAX_RECENT = 6;

/** The trails last added to a comparison in this browser, newest first. Storage can be missing or blocked. */
export function loadRecent(): TrailSummary[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = z.array(trailSummarySchema).safeParse(raw ? JSON.parse(raw) : []);
    return parsed.success ? parsed.data.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function addRecent(trail: TrailSummary): TrailSummary[] {
  const next = [trail, ...loadRecent().filter((item) => item.slug !== trail.slug)].slice(
    0,
    MAX_RECENT,
  );
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the list just is not kept.
  }
  return next;
}
