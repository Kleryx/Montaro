'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchMassifs } from './api';

/** The mountain groups (`areas.kind = massif`) with their trail counts, for the first list screen. */
export function useMassifs() {
  return useQuery({
    queryKey: ['explore-massifs'],
    queryFn: ({ signal }) => fetchMassifs(signal),
    staleTime: 5 * 60_000,
  });
}
