import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

import { useIsOffline } from '@/lib/network';

import {
  fetchSuggestions,
  fetchTrails,
  MIN_QUERY_LENGTH,
  SUGGEST_DELAY_MS,
  type TrailSummary,
} from './api';
import type { ExploreFilters, Position } from './filters';
import { loadLastResults, loadSavedTrails, matchesText, saveLastResults } from './offline';

/** The value after it stayed the same for `delay` ms. */
export function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useSuggestions(text: string, enabled: boolean) {
  const debounced = useDebounced(text.trim(), SUGGEST_DELAY_MS);
  const active = enabled && debounced.length >= MIN_QUERY_LENGTH && debounced.length <= 100;
  const query = useQuery({
    queryKey: ['explore', 'suggestions', debounced],
    queryFn: ({ signal }) => fetchSuggestions(debounced, null, signal),
    enabled: active,
  });
  return { query, active, text: debounced };
}

export type NearState = 'idle' | 'locating' | 'granted' | 'denied' | 'unavailable';

/** Asks for the location only when the user chooses "near me". */
export function useNearMe() {
  const [state, setState] = useState<NearState>('idle');
  const [position, setPosition] = useState<Position | null>(null);

  const request = useCallback(async (): Promise<Position | null> => {
    setState('locating');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setState('denied');
        return null;
      }
      const fix = await Location.getCurrentPositionAsync({});
      const next = { lon: fix.coords.longitude, lat: fix.coords.latitude };
      setPosition(next);
      setState('granted');
      return next;
    } catch {
      setState('unavailable');
      return null;
    }
  }, []);

  return { state, position, request };
}

export function useTrailSearch(q: string, filters: ExploreFilters, near: Position | null) {
  const offline = useIsOffline();
  const query = useInfiniteQuery({
    queryKey: ['explore', 'trails', q, filters, filters.sort === 'distance' ? near : null],
    queryFn: ({ pageParam, signal }) => fetchTrails(q, filters, near, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? null,
    enabled: !offline && (filters.sort !== 'distance' || near !== null),
  });
  const items: TrailSummary[] = query.data?.pages.flatMap((page) => page.items) ?? [];
  const firstPage = query.data?.pages[0];
  const total = firstPage?.total_estimate ?? null;

  useEffect(() => {
    if (firstPage && !q) void saveLastResults(firstPage.items);
  }, [firstPage, q]);

  const [stored, setStored] = useState<TrailSummary[]>([]);
  useEffect(() => {
    if (!offline) return;
    let alive = true;
    void Promise.all([loadSavedTrails(q), loadLastResults()]).then(([saved, last]) => {
      if (!alive) return;
      const seen = new Set(saved.map((trail) => trail.id));
      setStored([...saved, ...last.filter((trail) => !seen.has(trail.id) && matchesText(trail, q))]);
    });
    return () => {
      alive = false;
    };
  }, [offline, q]);

  return { query, items, total, offline, stored };
}
