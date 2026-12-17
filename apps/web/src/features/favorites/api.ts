import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export type FavoriteKind = 'trail' | 'place';

export const favoriteIdsKey = ['favorites', 'ids'] as const;
export const favoritePlacesKey = ['favorites', 'places'] as const;

export const favoriteIdsSchema = z.object({
  trails: z.array(z.string()),
  places: z.array(z.string()),
});
export type FavoriteIds = z.infer<typeof favoriteIdsSchema>;

export const favoritePlaceSchema = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string().nullable(),
  ele_m: z.number().nullable(),
  saved_at: z.string(),
});
export type FavoritePlace = z.infer<typeof favoritePlaceSchema>;

const placesPageSchema = z.object({ items: z.array(favoritePlaceSchema) });
const emptySchema = z.unknown();

export const fetchFavoriteIds = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/favorites/ids', { schema: favoriteIdsSchema, signal });

export const fetchFavoritePlaces = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/favorites/places', { schema: placesPageSchema, signal });

export const setFavorite = (kind: FavoriteKind, id: string, on: boolean) =>
  apiFetch(`/api/v1/me/favorites/${kind}/${encodeURIComponent(id)}`, {
    method: on ? 'PUT' : 'DELETE',
    schema: emptySchema,
  });
