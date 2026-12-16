import { ApiError } from '@/lib/api';

import { fetchRoute, type RouteRequest, type RouteResponse } from './api';
import { usePlannerStore } from './store';
import { type Activity, type PlannerError, UNTIMED_ACTIVITIES } from './types';

/** Wait after the last change before asking for a route. */
export const ROUTE_DELAY_MS = 300;

export type RouteFetcher = (request: RouteRequest, signal: AbortSignal) => Promise<RouteResponse>;

export interface SchedulerOptions {
  fetcher?: RouteFetcher;
  delayMs?: number;
}

/** Without the times when the walking-time model does not describe the activity (#1424). */
export function knownTimes(route: RouteResponse, activity: Activity): RouteResponse {
  if (!UNTIMED_ACTIVITIES.has(activity)) return route;
  return {
    ...route,
    stats: { ...route.stats, duration_s: null },
    legs: route.legs.map((leg) => ({ ...leg, duration_s: null })),
  };
}

/** The point a `validation_error` is about: the API names the field, `waypoints.<n>.lat`. */
function invalidPoint(error: ApiError): number | undefined {
  const fields = error.details.fields;
  if (!Array.isArray(fields)) return undefined;
  for (const item of fields as Array<{ field?: unknown }>) {
    const match = typeof item?.field === 'string' ? /^waypoints\.(\d+)\./.exec(item.field) : null;
    if (match) return Number(match[1]);
  }
  return undefined;
}

/** Maps a failed routing request to what the planner shows. */
export function toPlannerError(error: unknown): PlannerError {
  if (error instanceof ApiError) {
    if (error.code === 'network_error') return { code: 'offline' };
    if (error.code === 'waypoint_not_snappable') {
      const index = error.details.index;
      return typeof index === 'number'
        ? { code: error.code, index }
        : { code: 'waypoint_not_snappable' };
    }
    if (error.code === 'validation_error') {
      const index = invalidPoint(error);
      if (index !== undefined) return { code: 'invalid_point', index };
    }
    return { code: error.code };
  }
  return { code: 'unknown' };
}

/**
 * Keeps the route of `usePlannerStore` up to date: 300 ms after the last change it asks for a new
 * route, and a request that is still running when the plan changes again is cancelled. Returns the
 * function that stops it.
 */
export function startRouting(options: SchedulerOptions = {}): () => void {
  const fetcher = options.fetcher ?? fetchRoute;
  const delay = options.delayMs ?? ROUTE_DELAY_MS;
  const store = usePlannerStore;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;
  let seen = store.getState().revision;

  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    controller?.abort();
    controller = null;
  };

  const run = async (revision: number) => {
    timer = null;
    const { waypoints, profile, activity } = store.getState();
    const own = new AbortController();
    controller = own;
    try {
      const answer = await fetcher({ waypoints, profile }, own.signal);
      if (own.signal.aborted || store.getState().revision !== revision) return;
      store.getState().setRouting({ status: 'ready', route: knownTimes(answer, activity) });
    } catch (error) {
      if (own.signal.aborted || store.getState().revision !== revision) return;
      // No straight line is drawn between the points: the route stays empty and the error shows.
      store.getState().setRouting({ status: 'error', error: toPlannerError(error) });
    }
  };

  const schedule = () => {
    cancel();
    const state = store.getState();
    if (state.waypoints.length < 2) {
      if (state.status !== 'idle' || state.route || state.error) {
        state.setRouting({ status: 'idle' });
      }
      return;
    }
    state.setRouting({ status: 'loading' });
    const revision = state.revision;
    timer = setTimeout(() => void run(revision), delay);
  };

  const unsubscribe = store.subscribe((state) => {
    if (state.revision === seen) return;
    seen = state.revision;
    schedule();
  });
  const onOnline = () => {
    if (store.getState().error?.code === 'offline') store.getState().retry();
  };
  window.addEventListener('online', onOnline);
  schedule();

  return () => {
    unsubscribe();
    window.removeEventListener('online', onOnline);
    cancel();
  };
}
