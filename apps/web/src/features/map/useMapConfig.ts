'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchMapConfig, MAP_CONFIG_KEY } from './config';

/** The map configuration; it changes only with a new data version, so it stays fresh for 5 minutes. */
export function useMapConfig() {
  return useQuery({
    queryKey: MAP_CONFIG_KEY,
    queryFn: ({ signal }) => fetchMapConfig(signal),
    staleTime: 5 * 60_000,
  });
}
