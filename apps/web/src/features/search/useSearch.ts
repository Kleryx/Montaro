'use client';

import { useQuery } from '@tanstack/react-query';

import {
  fetchSearch,
  MIN_QUERY,
  SEARCH_TYPES,
  searchKey,
  type SearchType,
  SUGGESTION_LIMIT,
} from './api';

/** Results for `q` (already debounced by the caller); nothing is requested under 2 characters. */
export function useSearch(
  q: string,
  types: readonly SearchType[] = SEARCH_TYPES,
  limit = SUGGESTION_LIMIT,
  enabled = true,
) {
  const text = q.trim();
  return useQuery({
    queryKey: searchKey(text, types),
    queryFn: ({ signal }) => fetchSearch(text, types, limit, signal),
    enabled: enabled && text.length >= MIN_QUERY,
  });
}
