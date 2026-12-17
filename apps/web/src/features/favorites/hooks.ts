'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { savedIdsKey, savedListKey } from '@/features/saved-trails/api';
import { ApiError } from '@/lib/api';

import {
  type FavoriteIds,
  type FavoriteKind,
  favoriteIdsKey,
  favoritePlacesKey,
  fetchFavoriteIds,
  setFavorite,
} from './api';

const field = (kind: FavoriteKind) => (kind === 'trail' ? 'trails' : 'places');

/** Every favourite id of the signed-in user, shared by all hearts (`401` means anonymous). */
export function useFavoriteIds() {
  const query = useQuery({
    queryKey: favoriteIdsKey,
    queryFn: ({ signal }) => fetchFavoriteIds(signal),
  });
  const anonymous = query.error instanceof ApiError && query.error.status === 401;
  return { query, anonymous };
}

/** Adds or removes a favourite. The hearts change at once and go back when the API refuses. */
export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id, on }: { kind: FavoriteKind; id: string; on: boolean }) =>
      setFavorite(kind, id, on),
    onMutate: async ({ kind, id, on }) => {
      await client.cancelQueries({ queryKey: favoriteIdsKey });
      const previous = client.getQueryData<FavoriteIds>(favoriteIdsKey);
      client.setQueryData<FavoriteIds>(favoriteIdsKey, (old) => {
        const base = old ?? { trails: [], places: [] };
        const list = base[field(kind)].filter((x) => x !== id);
        return { ...base, [field(kind)]: on ? [...list, id] : list };
      });
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) client.setQueryData(favoriteIdsKey, context.previous);
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: favoriteIdsKey }),
        client.invalidateQueries({ queryKey: favoritePlacesKey }),
        client.invalidateQueries({ queryKey: savedIdsKey }),
        client.invalidateQueries({ queryKey: savedListKey }),
      ]);
    },
  });
}
