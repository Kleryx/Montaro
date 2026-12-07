import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';

import { fetchMe, type Me } from './client';

export const ME_QUERY_KEY = ['auth', 'me'] as const;

/** The signed-in user (`null` when signed out). */
export function useMe(): UseQueryResult<Me | null> {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: fetchMe, staleTime: 0 });
}

/** Stores a freshly signed-in user so every screen sees the new session at once. */
export function useSetMe(): (user: Me | null) => void {
  const client = useQueryClient();
  return useCallback((user) => client.setQueryData(ME_QUERY_KEY, user), [client]);
}
