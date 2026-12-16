import type { RouteResponse } from '@/features/planner/api';
import { markerLabel } from '@/features/planner/coords';
import type { Night, Waypoint } from '@/features/planner/types';

/** One value per field of a stage; `null` is unknown, never 0. */
export interface Figures {
  moving_s: number | null;
  ascent_m: number | null;
  descent_m: number | null;
}

/** The way from one point of the plan to the next. */
export interface Stage extends Figures {
  /** 0-based position on the route. */
  index: number;
  from: string;
  to: string;
  /** The point the stage ends at: sleeping there ends the day. */
  endId: string;
  night: Night | null;
}

export interface Day extends Figures {
  number: number;
  stages: Stage[];
}

/**
 * The stages of the plan: one between every two points, with the figures of that leg of the route.
 * Without a route (still loading, or routing failed) the figures are unknown.
 */
export function stagesOf(waypoints: readonly Waypoint[], route: RouteResponse | null): Stage[] {
  const legs = route && route.legs.length === waypoints.length - 1 ? route.legs : null;
  return waypoints.slice(1).map((end, index) => {
    const leg = legs?.[index];
    return {
      index,
      from: markerLabel(index, waypoints.length),
      to: markerLabel(index + 1, waypoints.length),
      endId: end.id,
      night: end.night ?? null,
      moving_s: leg?.duration_s ?? null,
      ascent_m: leg?.ascent_m ?? null,
      descent_m: leg?.descent_m ?? null,
    };
  });
}

/** A sum with an unknown part is unknown: a smaller total would look like the whole day. */
function total(values: Array<number | null>): number | null {
  let sum = 0;
  for (const value of values) {
    if (value === null) return null;
    sum += value;
  }
  return sum;
}

/** The stages grouped in days: a day ends at the point where the user sleeps. */
export function daysOf(stages: readonly Stage[]): Day[] {
  const groups: Stage[][] = [];
  let open: Stage[] = [];
  for (const stage of stages) {
    open.push(stage);
    if (stage.night) {
      groups.push(open);
      open = [];
    }
  }
  if (open.length > 0) groups.push(open);
  return groups.map((group, index) => ({
    number: index + 1,
    stages: group,
    moving_s: total(group.map((stage) => stage.moving_s)),
    ascent_m: total(group.map((stage) => stage.ascent_m)),
    descent_m: total(group.map((stage) => stage.descent_m)),
  }));
}
