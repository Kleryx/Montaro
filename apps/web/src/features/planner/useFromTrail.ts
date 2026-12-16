'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { fetchTrail, type TrailForPlanner } from './api';
import { usePlannerStore } from './store';
import { ACTIVITIES, type Activity, type LineString, profileOf } from './types';

function activityOf(activity: string): Activity {
  return (ACTIVITIES as readonly string[]).includes(activity) ? (activity as Activity) : 'hiking';
}

/** The trail line as one list of positions, or `null` when the trail has no geometry. */
export function trailLine(trail: TrailForPlanner): LineString | null {
  const geometry = trail.geometry;
  if (!geometry) return null;
  const coordinates =
    geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates.flat();
  return coordinates.length >= 2 ? { type: 'LineString', coordinates } : null;
}

/**
 * `?from_trail=<slug>`: loads the trail and puts its start and end on the plan. The plan is loaded
 * once per slug; a trail without a known geometry is an error, never a guess.
 */
export function useFromTrail(slug: string | null) {
  const query = useQuery({
    queryKey: ['planner', 'trail', slug],
    queryFn: ({ signal }) => fetchTrail(slug ?? '', signal),
    enabled: slug !== null && slug !== '',
  });
  const loaded = useRef<string | null>(null);
  const line = query.data ? trailLine(query.data) : null;

  useEffect(() => {
    const trail = query.data;
    if (!trail || !line || loaded.current === trail.slug) return;
    loaded.current = trail.slug;
    const start = line.coordinates[0];
    const end = line.coordinates.at(-1);
    if (!start || !end || start.length < 2 || end.length < 2) return;
    usePlannerStore.getState().loadPlan({
      name: trail.name,
      waypoints: [
        { lon: start[0] ?? 0, lat: start[1] ?? 0 },
        { lon: end[0] ?? 0, lat: end[1] ?? 0 },
      ],
      geometry: line,
      profile: profileOf(activityOf(trail.activity)),
      activity: activityOf(trail.activity),
    });
  }, [query.data, line]);

  return {
    isLoading: query.isPending && query.fetchStatus !== 'idle',
    isError: query.isError,
    noGeometry: Boolean(query.data) && line === null,
  };
}
