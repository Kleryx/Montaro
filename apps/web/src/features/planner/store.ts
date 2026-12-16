import { create } from 'zustand';

import type { RouteResponse } from './api';
import {
  type LineString,
  MAX_HISTORY,
  MAX_WAYPOINTS,
  type Night,
  type PlannerError,
  type PlannerStatus,
  type PlanPoint,
  planPoint,
  type Profile,
  type RouteOptions,
  type Waypoint,
} from './types';

/** What an undo step restores. */
interface Snapshot {
  waypoints: Waypoint[];
  profile: Profile;
  options: RouteOptions;
}

export interface PlannerState extends Snapshot {
  route: RouteResponse | null;
  status: PlannerStatus;
  error: PlannerError | null;
  /** Set when an addition was refused because of the waypoint limit. */
  notice: 'limit' | null;
  /** Name and geometry of a plan loaded with `loadPlan`, until the first change. */
  name: string | null;
  loadedGeometry: LineString | null;
  past: Snapshot[];
  future: Snapshot[];
  /** Grows with every change that needs a new route (also undo, redo and retry). */
  revision: number;

  addWaypoint: (lon: number, lat: number) => boolean;
  insertWaypoint: (index: number, lon: number, lat: number) => boolean;
  moveWaypoint: (id: string, lon: number, lat: number) => void;
  removeWaypoint: (id: string) => void;
  /** Marks (or, with `null`, unmarks) the point as a place to sleep; the route stays the same. */
  setNight: (id: string, night: Night | null) => void;
  reorderWaypoint: (from: number, to: number) => void;
  reverse: () => void;
  clear: () => void;
  setProfile: (profile: Profile) => void;
  setOption: (option: keyof RouteOptions, value: boolean) => void;
  undo: () => void;
  redo: () => void;
  loadPlan: (plan: {
    name: string;
    waypoints: PlanPoint[];
    geometry: LineString | null;
    profile: Profile;
  }) => void;
  retry: () => void;
  dismissNotice: () => void;
  /** Used by the routing scheduler. */
  setRouting: (result: {
    status: PlannerStatus;
    route?: RouteResponse | null;
    error?: PlannerError | null;
  }) => void;
}

let nextId = 0;
export function newWaypointId(): string {
  nextId += 1;
  return `wp-${nextId}`;
}

const DEFAULT_OPTIONS: RouteOptions = { prefer_marked: true, avoid_roads: true };

type Data = Pick<
  PlannerState,
  | 'waypoints'
  | 'profile'
  | 'options'
  | 'route'
  | 'status'
  | 'error'
  | 'notice'
  | 'name'
  | 'loadedGeometry'
  | 'past'
  | 'future'
  | 'revision'
>;

export function initialPlannerData(): Data {
  return {
    waypoints: [],
    profile: 'hiking',
    options: { ...DEFAULT_OPTIONS },
    route: null,
    status: 'idle',
    error: null,
    notice: null,
    name: null,
    loadedGeometry: null,
    past: [],
    future: [],
    revision: 0,
  };
}

function snapshot(state: Snapshot): Snapshot {
  return { waypoints: state.waypoints, profile: state.profile, options: state.options };
}

/** The state after a change: the old plan goes on the undo stack and the old route is dropped. */
function changed(state: PlannerState, next: Partial<Snapshot>): Partial<PlannerState> {
  return {
    ...next,
    past: [...state.past, snapshot(state)].slice(-MAX_HISTORY),
    future: [],
    ...stale(state),
    notice: null,
    name: null,
    loadedGeometry: null,
  };
}

/** Whether two steps have the same route: only something else, such as a night, differs. */
function sameRoute(a: Snapshot, b: Snapshot): boolean {
  return (
    a.profile === b.profile &&
    a.options === b.options &&
    a.waypoints.length === b.waypoints.length &&
    a.waypoints.every((point, index) => {
      const other = b.waypoints[index];
      return other?.id === point.id && other.lon === point.lon && other.lat === point.lat;
    })
  );
}

/** What undo and redo restore: a step with another route also drops the route on the screen. */
function restored(state: PlannerState, step: Snapshot): Partial<PlannerState> {
  if (!sameRoute(state, step)) {
    return { ...step, ...stale(state), notice: null, name: null, loadedGeometry: null };
  }
  return {
    notice: null,
    waypoints: step.waypoints.map((point, index) => {
      const snapped = state.waypoints[index]?.snapped;
      return snapped ? { ...point, snapped } : point;
    }),
  };
}

function stale(state: PlannerState): Partial<PlannerState> {
  return { route: null, error: null, status: 'idle', revision: state.revision + 1 };
}

export const usePlannerStore = create<PlannerState>()((set, get) => ({
  ...initialPlannerData(),

  addWaypoint: (lon, lat) => {
    const state = get();
    if (state.waypoints.length >= MAX_WAYPOINTS) {
      set({ notice: 'limit' });
      return false;
    }
    set(changed(state, { waypoints: [...state.waypoints, { id: newWaypointId(), lon, lat }] }));
    return true;
  },

  insertWaypoint: (index, lon, lat) => {
    const state = get();
    if (state.waypoints.length >= MAX_WAYPOINTS) {
      set({ notice: 'limit' });
      return false;
    }
    const at = Math.min(Math.max(index, 0), state.waypoints.length);
    const waypoints = [...state.waypoints];
    waypoints.splice(at, 0, { id: newWaypointId(), lon, lat });
    set(changed(state, { waypoints }));
    return true;
  },

  moveWaypoint: (id, lon, lat) => {
    const state = get();
    if (!state.waypoints.some((point) => point.id === id)) return;
    set(
      changed(state, {
        waypoints: state.waypoints.map((point) =>
          point.id === id ? { id, ...planPoint({ ...point, lon, lat }) } : point,
        ),
      }),
    );
  },

  removeWaypoint: (id) => {
    const state = get();
    if (!state.waypoints.some((point) => point.id === id)) return;
    set(changed(state, { waypoints: state.waypoints.filter((point) => point.id !== id) }));
  },

  setNight: (id, night) => {
    const state = get();
    if (!state.waypoints.some((point) => point.id === id)) return;
    set({
      waypoints: state.waypoints.map((point) => {
        if (point.id !== id) return point;
        const { night: _before, ...rest } = point;
        return night ? { ...rest, night } : rest;
      }),
      past: [...state.past, snapshot(state)].slice(-MAX_HISTORY),
      future: [],
    });
  },

  reorderWaypoint: (from, to) => {
    const state = get();
    const { length } = state.waypoints;
    if (from === to || from < 0 || to < 0 || from >= length || to >= length) return;
    const waypoints = [...state.waypoints];
    const [moved] = waypoints.splice(from, 1);
    if (!moved) return;
    waypoints.splice(to, 0, moved);
    set(changed(state, { waypoints }));
  },

  reverse: () => {
    const state = get();
    if (state.waypoints.length < 2) return;
    set(changed(state, { waypoints: [...state.waypoints].reverse() }));
  },

  clear: () => {
    const state = get();
    if (state.waypoints.length === 0) return;
    set(changed(state, { waypoints: [] }));
  },

  setProfile: (profile) => {
    const state = get();
    if (state.profile === profile) return;
    set(changed(state, { profile }));
  },

  setOption: (option, value) => {
    const state = get();
    if (state.options[option] === value) return;
    set(changed(state, { options: { ...state.options, [option]: value } }));
  },

  undo: () => {
    const state = get();
    const previous = state.past.at(-1);
    if (!previous) return;
    set({
      ...restored(state, previous),
      past: state.past.slice(0, -1),
      future: [snapshot(state), ...state.future],
    });
  },

  redo: () => {
    const state = get();
    const [next, ...rest] = state.future;
    if (!next) return;
    set({
      ...restored(state, next),
      past: [...state.past, snapshot(state)].slice(-MAX_HISTORY),
      future: rest,
    });
  },

  loadPlan: ({ name, waypoints, geometry, profile }) => {
    const state = get();
    set({
      ...initialPlannerData(),
      options: state.options,
      revision: state.revision + 1,
      waypoints: waypoints
        .slice(0, MAX_WAYPOINTS)
        .map((point) => ({ id: newWaypointId(), ...planPoint(point) })),
      profile,
      name,
      loadedGeometry: geometry,
    });
  },

  retry: () => set((state) => ({ revision: state.revision + 1, error: null })),
  dismissNotice: () => set({ notice: null }),
  setRouting: ({ status, route = null, error = null }) => {
    const state = get();
    // The routing result of a plan: snapped positions go on the waypoints, outside the history.
    const waypoints =
      route && route.waypoints_snapped.length === state.waypoints.length
        ? state.waypoints.map((point, index) => {
            const snapped = route.waypoints_snapped[index];
            return snapped ? { ...point, snapped: { lon: snapped.lon, lat: snapped.lat } } : point;
          })
        : state.waypoints;
    set({ status, route, error, waypoints });
  },
}));

/** Back to an empty planner (tests, and leaving the page). */
export function resetPlanner(): void {
  usePlannerStore.setState(initialPlannerData());
}
