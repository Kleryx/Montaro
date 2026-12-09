/** Pure: which announcements are due for a position along the route. Each fires only once. */
import type { DecisionPoint } from './decisionPoints';

/** The instruction is given this many metres before the decision point. */
export const ANNOUNCE_BEFORE_M = 100;

export interface GuidanceState {
  /** Index of the next decision point not yet handled. */
  next: number;
  /** Last whole kilometre handled; `null` before the first position. */
  km: number | null;
}

export const INITIAL_GUIDANCE_STATE: GuidanceState = { next: 0, km: null };

export type GuidanceEvent =
  | { kind: 'point'; point: DecisionPoint }
  | { kind: 'kilometre'; km: number };

/**
 * Moves the state to the position `alongM`. Points already passed are dropped without a message
 * (for example when navigation starts in the middle of the route). At most one point message is
 * given per call; a closer second point is given at the next position.
 */
export function advance(
  state: GuidanceState,
  points: readonly DecisionPoint[],
  alongM: number,
): { state: GuidanceState; events: GuidanceEvent[] } {
  const events: GuidanceEvent[] = [];
  let next = state.next;
  while (next < points.length && (points[next] as DecisionPoint).alongM < alongM) next += 1;
  const point = points[next];
  if (point !== undefined && point.alongM - alongM <= ANNOUNCE_BEFORE_M) {
    events.push({ kind: 'point', point });
    next += 1;
  }
  const whole = Math.floor(alongM / 1000);
  if (state.km !== null && whole > state.km) events.push({ kind: 'kilometre', km: whole });
  return { state: { next, km: state.km === null ? whole : Math.max(state.km, whole) }, events };
}
