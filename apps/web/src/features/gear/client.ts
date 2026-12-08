import { apiFetch } from '@/lib/api';

import {
  type GearList,
  type GearListItem,
  emptySchema,
  gearListSchema,
  gearListsSchema,
  type InventoryCategory,
  inventoryItemSchema,
  inventorySchema,
  recommendationsSchema,
} from './schemas';

export const MAX_LISTS = 50;
export const MAX_LIST_ITEMS = 200;
export const MAX_INVENTORY = 500;

export interface RecommendationParams {
  trailSlug: string;
  date: string;
  withKids: boolean;
  withDog: boolean;
}

export const recommendationsKey = (p: RecommendationParams) =>
  ['gear', 'recommendations', p.trailSlug, p.date, p.withKids, p.withDog] as const;
export const listsKey = ['gear', 'lists'] as const;
export const inventoryKey = ['gear', 'inventory'] as const;

export function fetchRecommendations(p: RecommendationParams, signal?: AbortSignal) {
  const query = new URLSearchParams({
    trail_slug: p.trailSlug,
    date: p.date,
    with_kids: String(p.withKids),
    with_dog: String(p.withDog),
  });
  return apiFetch(`/api/v1/gear/recommendations?${query.toString()}`, {
    schema: recommendationsSchema,
    signal,
  });
}

export const createListFromRecommendations = (body: {
  trail_slug: string;
  date: string;
  name: string;
}) =>
  apiFetch('/api/v1/gear/lists/from-recommendations', {
    method: 'POST',
    body,
    schema: gearListSchema,
  });

export const fetchLists = (signal?: AbortSignal) =>
  apiFetch('/api/v1/gear/lists', { schema: gearListsSchema, signal });

export const createList = (name: string) =>
  apiFetch('/api/v1/gear/lists', { method: 'POST', body: { name }, schema: gearListSchema });

export const deleteList = (id: string) =>
  apiFetch(`/api/v1/gear/lists/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

/** An item as sent to the API: `id` is missing for an item that was just added. */
export type ListItemInput = Omit<GearListItem, 'id'> & { id?: string };

/** The API replaces the list's items with the ones sent. */
export const saveListItems = (id: string, items: ListItemInput[]) =>
  apiFetch(`/api/v1/gear/lists/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { items },
    schema: gearListSchema,
  });

export const toInput = (list: GearList): ListItemInput[] =>
  list.items.map((item) => ({
    id: item.id,
    name: item.name,
    checked: item.checked,
    inventory_item_id: item.inventory_item_id ?? null,
    weight_g: item.weight_g ?? null,
  }));

export interface InventoryInput {
  name: string;
  category: InventoryCategory;
  weight_g: number | null;
  notes: string;
  expires_on: string | null;
}

export const fetchInventory = (signal?: AbortSignal) =>
  apiFetch('/api/v1/gear/inventory', { schema: inventorySchema, signal });

export const createInventoryItem = (body: InventoryInput) =>
  apiFetch('/api/v1/gear/inventory', { method: 'POST', body, schema: inventoryItemSchema });

export const updateInventoryItem = (id: string, body: InventoryInput) =>
  apiFetch(`/api/v1/gear/inventory/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: inventoryItemSchema,
  });

export const deleteInventoryItem = (id: string) =>
  apiFetch(`/api/v1/gear/inventory/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
