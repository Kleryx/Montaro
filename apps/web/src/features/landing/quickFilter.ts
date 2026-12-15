/** The quick filter of the landing page (#1036): time, difficulty and area, as `GET /api/v1/trails` parameters. */

export const TIMES = ['short', 'medium', 'long'] as const;
export const LEVELS = ['easy', 'medium', 'hard'] as const;
export type Time = (typeof TIMES)[number];
export type Level = (typeof LEVELS)[number];

/** `null` means "any": the parameter is left out. */
export type Zone = { kind: 'any' } | { kind: 'near'; lon: number; lat: number } | { kind: 'massif'; id: string };

export interface QuickChoice {
  time: Time | null;
  level: Level | null;
  zone: Zone;
}

const HOUR_S = 3600;

/** Under 3 hours, 3 to 6 hours, over 6 hours, from the estimated duration of the trail. */
const TIME_PARAMS: Record<Time, [name: string, value: number][]> = {
  short: [['duration_max', 3 * HOUR_S]],
  medium: [
    ['duration_min', 3 * HOUR_S],
    ['duration_max', 6 * HOUR_S],
  ],
  long: [['duration_min', 6 * HOUR_S]],
};

/** The effort (1 to 4) that the API computes from length and ascent; there is no other difficulty score. */
const LEVEL_EFFORT: Record<Level, number[]> = { easy: [1], medium: [2], hard: [3, 4] };

/** The filters of the choice, in the same parameters as the Explore URL, so the two lists match. */
export function quickParams(choice: QuickChoice): URLSearchParams {
  const params = new URLSearchParams();
  if (choice.time) for (const [name, value] of TIME_PARAMS[choice.time]) params.set(name, String(value));
  if (choice.level) for (const effort of LEVEL_EFFORT[choice.level]) params.append('effort', String(effort));
  if (choice.zone.kind === 'massif') params.set('area_id', choice.zone.id);
  if (choice.zone.kind === 'near') {
    params.set('near', `${choice.zone.lon},${choice.zone.lat}`);
    params.set('sort', 'distance');
  }
  return params;
}
