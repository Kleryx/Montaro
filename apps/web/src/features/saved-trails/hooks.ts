'use client';

import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError } from '@/lib/api';

import {
  fetchSavedIds,
  saveTrail,
  savedIdsKey,
  type SavedIds,
  savedListKey,
  unsaveTrail,
} from './api';

/** The ids of the saved trails; shared by every button and by the page (`401` means anonymous). */
export function useSavedIds() {
  const query = useQuery({
    queryKey: savedIdsKey,
    queryFn: ({ signal }) => fetchSavedIds(signal),
  });
  const anonymous = query.error instanceof ApiError && query.error.status === 401;
  return { query, anonymous };
}

function setSaved(client: QueryClient, trailId: string, saved: boolean) {
  client.setQueryData<SavedIds>(savedIdsKey, (old) => {
    const ids = (old?.ids ?? []).filter((id) => id !== trailId);
    return { ids: saved ? [...ids, trailId] : ids };
  });
}

/**
 * Saves or unsaves a trail. The ids cache changes at once and goes back to what it was when the
 * API refuses; the caller shows the error.
 */
export function useToggleSaved() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ trailId, saved }: { trailId: string; saved: boolean }) =>
      saved ? saveTrail(trailId) : unsaveTrail(trailId),
    onMutate: async ({ trailId, saved }) => {
      await client.cancelQueries({ queryKey: savedIdsKey });
      const previous = client.getQueryData<SavedIds>(savedIdsKey);
      setSaved(client, trailId, saved);
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) client.setQueryData(savedIdsKey, context.previous);
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: savedIdsKey }),
        client.invalidateQueries({ queryKey: savedListKey }),
      ]);
    },
  });
}
