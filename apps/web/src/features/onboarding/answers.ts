import { z } from 'zod';

import { applyFilters, EMPTY_FILTERS, type TrailFilters } from '../explore-filters/filters';

/** The answers of the `/start` questions. They live only in this browser, never on the server. */
export const EXPERIENCES = ['first', 'few', 'experienced'] as const;
export const DURATIONS = ['short', 'half', 'full'] as const;
export const TRANSPORTS = ['car', 'any'] as const;

export type Experience = (typeof EXPERIENCES)[number];
export type Duration = (typeof DURATIONS)[number];
export type Transport = (typeof TRANSPORTS)[number];

export interface Answers {
  experience: Experience | null;
  duration: Duration | null;
  area: { id: string; name: string } | null;
  transport: Transport | null;
}

export const EMPTY_ANSWERS: Answers = {
  experience: null,
  duration: null,
  area: null,
  transport: null,
};

export const STORAGE_KEY = 'montaro.onboarding';

/** `duration_max` in seconds: 3 h, 5 h and 8 h. */
export const DURATION_MAX_S: Record<Duration, number> = {
  short: 3 * 3600,
  half: 5 * 3600,
  full: 8 * 3600,
};

/** The questions that must be answered before suggestions appear (the area and transport are optional). */
export function isComplete(answers: Answers): boolean {
  return answers.experience !== null && answers.duration !== null;
}

/**
 * The list filters for the answers: first hike → effort 1–2, technical difficulty up to T2 and no
 * trail with unknown values; a few hikes → effort 1–3; the duration caps `duration_max`.
 */
export function answersToFilters(answers: Answers): TrailFilters {
  const filters: TrailFilters = { ...EMPTY_FILTERS };
  if (answers.experience === 'first') {
    filters.effort = [1, 2];
    filters.sacMax = 'T2';
    filters.includeUnknown = false;
  } else if (answers.experience === 'few') {
    filters.effort = [1, 2, 3];
  }
  if (answers.duration) filters.durationMax = DURATION_MAX_S[answers.duration];
  if (answers.area) filters.areaId = answers.area.id;
  return filters;
}

/** The query string of `GET /api/v1/trails` for the answers. */
export function answersToQuery(answers: Answers): string {
  return applyFilters(new URLSearchParams(), answersToFilters(answers)).toString();
}

const stored = z.object({
  experience: z.enum(EXPERIENCES).nullable().catch(null),
  duration: z.enum(DURATIONS).nullable().catch(null),
  area: z.object({ id: z.string().uuid(), name: z.string() }).nullable().catch(null),
  // Answers saved while "by train" existed read as "any".
  transport: z
    .preprocess((v) => (v === 'train' ? 'any' : v), z.enum(TRANSPORTS))
    .nullable()
    .catch(null),
});

/** The saved answers; anything missing or damaged reads as "not answered". */
export function loadAnswers(): Answers {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_ANSWERS;
    const parsed = stored.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY_ANSWERS;
  } catch {
    return EMPTY_ANSWERS;
  }
}

export function saveAnswers(answers: Answers): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
  } catch {
    // Private mode or storage blocked: the answers just do not persist.
  }
}

export function clearAnswers(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}
