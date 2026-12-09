/** Where the route comes from: the trail or plan saved on the phone (offline), or the API. */
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { fetchPlan, planSchema, type Plan } from '@/features/offline-trails/api';
import { getDatabase, getPlanRow } from '@/features/offline-trails/store';
import { fetchProfile, trailKey } from '@/features/trail/api';
import { useTrail } from '@/features/trail/useTrail';
import { useIsOffline } from '@/lib/network';

import { buildRoute, type Route } from './geometry';
import { profileFromRoute, type ElevationProfile } from './profile';

export type RouteErrorCode = 'no_geometry' | 'not_found' | 'retired' | 'unavailable' | 'no_target';

export interface NavigationTarget {
  kind: 'trail' | 'plan';
  /** Trail slug or plan id. */
  key: string;
  /** Server id of the trail or plan, for the activity. */
  id: string;
  name: string;
  route: Route;
  profile: ElevationProfile | null;
  /** Duration of the whole route in seconds; `null` when unknown. */
  durationS: number | null;
}

export type NavigationSource =
  | { status: 'loading' }
  | { status: 'ready'; target: NavigationTarget }
  | { status: 'error'; code: RouteErrorCode; retry?: () => void };

function loadSavedPlan(id: string): Plan | null {
  try {
    const row = getPlanRow(getDatabase(), id);
    if (!row) return null;
    const parsed = planSchema.safeParse(JSON.parse(row.json) as unknown);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function planTarget(plan: Plan): NavigationSource {
  const route = buildRoute([plan.geometry.coordinates]);
  if (route.segments.length === 0) return { status: 'error', code: 'no_geometry' };
  return {
    status: 'ready',
    target: {
      kind: 'plan',
      key: plan.id,
      id: plan.id,
      name: plan.name,
      route,
      // A plan has no stored duration or profile: only the elevations of its own geometry count.
      profile: profileFromRoute(route),
      durationS: null,
    },
  };
}

/** A trail by slug: online data, or the copy saved on the phone when there is no connection. */
export function useTrailSource(slug: string): NavigationSource {
  const state = useTrail(slug);
  const offline = useIsOffline();
  const onlineTrail = state.status === 'online' ? state.trail : null;
  const profileQuery = useQuery({
    queryKey: [...trailKey(slug), 'profile'],
    queryFn: ({ signal }) => fetchProfile(slug, signal),
    enabled: onlineTrail !== null && !offline,
    retry: false,
  });
  return useMemo<NavigationSource>(() => {
    if (state.status === 'loading') return { status: 'loading' };
    if (state.status === 'notFound') return { status: 'error', code: 'not_found' };
    if (state.status === 'retired') return { status: 'error', code: 'retired' };
    if (state.status === 'error') return { status: 'error', code: 'unavailable', retry: state.retry };
    const trail = state.status === 'online' ? state.trail : state.offline.trail;
    const profile = state.status === 'online' ? (profileQuery.data ?? null) : state.offline.profile;
    const route = buildRoute(trail.geometry ? trail.geometry.coordinates : []);
    if (route.segments.length === 0) return { status: 'error', code: 'no_geometry' };
    const elevations: ElevationProfile | null = profile
      ? { distancesM: profile.distances_m, elevationsM: profile.elevations_m }
      : profileFromRoute(route);
    return {
      status: 'ready',
      target: {
        kind: 'trail',
        key: trail.slug,
        id: trail.id,
        name: trail.name,
        route,
        profile: elevations,
        durationS: trail.duration_s,
      },
    };
  }, [state, profileQuery.data]);
}

/** A plan by id: the copy saved on the phone when offline, otherwise the API. */
export function usePlanSource(id: string): NavigationSource {
  const offline = useIsOffline();
  const saved = useMemo(() => loadSavedPlan(id), [id]);
  const query = useQuery({
    queryKey: ['plan', id],
    queryFn: ({ signal }) => fetchPlan(id, signal).then((result) => result.plan),
    enabled: !(offline && saved !== null),
    retry: false,
  });
  return useMemo<NavigationSource>(() => {
    if (offline && saved) return planTarget(saved);
    if (query.data) return planTarget(query.data);
    if (saved && (query.isError || query.fetchStatus === 'paused')) return planTarget(saved);
    if (query.isError) return { status: 'error', code: 'unavailable', retry: () => void query.refetch() };
    return { status: 'loading' };
  }, [id, offline, saved, query]);
}
