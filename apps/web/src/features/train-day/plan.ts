/** Estimates of a day trip by train. Every time is an estimate; nothing here is a promise. */

/** Walking speed used for the straight-line walk from the station (km/h). */
export const WALK_KMH = 4;
export const BREAK_FACTOR = 1.2;
export const WALK_ROUND_MIN = 5;
export const MIN_MARGIN_MIN = 30;

export type ReturnState =
  | { kind: 'ok'; marginMin: number }
  | { kind: 'tight'; marginMin: number }
  | { kind: 'none' };

/** `HH:MM` to minutes after midnight; `null` when it is not a time. */
export function toMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Minutes after midnight to `HH:MM` (days past midnight wrap around). */
export function toClock(minutes: number): string {
  const inside = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(inside / 60);
  const m = inside % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Straight-line walk at 4 km/h, rounded up to 5 minutes. */
export function walkMinutes(distanceM: number): number {
  const exact = (distanceM / 1000 / WALK_KMH) * 60;
  return Math.ceil(exact / WALK_ROUND_MIN - 1e-9) * WALK_ROUND_MIN;
}

export interface DayPlan {
  arrivalMin: number;
  walkMin: number;
  startMin: number;
  /** `null` when the trail has no known duration. */
  endMin: number | null;
}

/** Start = arrival + walk to the trailhead; end = start + the trail duration + 20% for breaks. */
export function planDay(
  arrival: string,
  distanceM: number,
  durationS: number | null,
): DayPlan | null {
  const arrivalMin = toMinutes(arrival);
  if (arrivalMin === null) return null;
  const walkMin = walkMinutes(distanceM);
  const startMin = arrivalMin + walkMin;
  const endMin =
    durationS === null ? null : startMin + Math.ceil((durationS / 60) * BREAK_FACTOR);
  return { arrivalMin, walkMin, startMin, endMin };
}

export interface DepartureChoice<T> {
  departure: T;
  marginMin: number;
}

/** Departures at or after the estimated end, each with its margin in minutes. */
export function returnOptions<T extends { time: string }>(
  departures: T[],
  endMin: number,
): DepartureChoice<T>[] {
  return departures
    .flatMap((departure) => {
      const time = toMinutes(departure.time);
      return time !== null && time >= endMin ? [{ departure, marginMin: time - endMin }] : [];
    })
    .sort((a, b) => a.marginMin - b.marginMin);
}

/** The state of the way back, judged on the first train after the end. */
export function returnState(options: { marginMin: number }[]): ReturnState {
  const first = options[0];
  if (!first) return { kind: 'none' };
  return first.marginMin >= MIN_MARGIN_MIN
    ? { kind: 'ok', marginMin: first.marginMin }
    : { kind: 'tight', marginMin: first.marginMin };
}
