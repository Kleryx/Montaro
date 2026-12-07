import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';

import { ApiError } from './api';

export const DAY_MS = 24 * 60 * 60 * 1000;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    // gcTime must be at least as long as the persisted cache's maxAge.
    defaultOptions: { queries: { staleTime: 60_000, gcTime: DAY_MS, retry: shouldRetry } },
  });
}

export const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'montaro:query',
});
