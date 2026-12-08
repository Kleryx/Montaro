'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

import { fetchTrailPage, trailsQuery } from './api';

export const TRAILS_KEY = 'explore-trails';

/** The trails of the Explore list: an infinite query on the filters, `bbox` and `near` of the URL. */
export function useTrails() {
  const searchParams = useSearchParams();
  const query = useMemo(
    () => trailsQuery(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const result = useInfiniteQuery({
    queryKey: [TRAILS_KEY, query],
    queryFn: ({ pageParam, signal }) => fetchTrailPage(query, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  const items = useMemo(
    () => result.data?.pages.flatMap((page) => page.items) ?? [],
    [result.data],
  );
  const total = result.data?.pages[0]?.total_estimate ?? null;
  return { ...result, items, total, query };
}
