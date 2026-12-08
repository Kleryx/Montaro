import { z } from 'zod';

import { trailSummarySchema } from '@/features/explore/api';
import { planSummarySchema } from '@/features/planner-save/api';
import { apiFetch } from '@/lib/api';

export const COLLECTION_PAGE_LIMIT = 100;
export const collectionsKey = ['collections'] as const;
export const collectionKey = (id: string) => ['collections', id] as const;

export const VISIBILITIES = ['private', 'link', 'public'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const collectionSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  visibility: z.enum(VISIBILITIES),
  item_count: z.number(),
  contains: z.boolean().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type CollectionSummary = z.infer<typeof collectionSummarySchema>;

const pageSchema = z.object({
  items: z.array(collectionSummarySchema),
  next_cursor: z.string().nullable(),
});

const itemSchema = z.object({
  type: z.enum(['trail', 'plan']),
  id: z.string(),
  position: z.number(),
  trail: trailSummarySchema.nullable(),
  plan: planSummarySchema.nullable(),
});
export type CollectionItem = z.infer<typeof itemSchema>;

export const collectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  visibility: z.enum(VISIBILITIES),
  owner: z.object({ id: z.string(), display_name: z.string() }),
  items: z.array(itemSchema),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Collection = z.infer<typeof collectionSchema>;

export interface ItemRef {
  type: 'trail' | 'plan';
  id: string;
}

/** The user's collections; with `contains`, each one says whether it holds that item. */
export function fetchCollections(
  contains?: ItemRef,
  signal?: AbortSignal,
): Promise<z.infer<typeof pageSchema>> {
  const params = new URLSearchParams({ limit: String(COLLECTION_PAGE_LIMIT) });
  if (contains) {
    params.set('contains_type', contains.type);
    params.set('contains_id', contains.id);
  }
  return apiFetch(`/api/v1/collections?${params.toString()}`, { schema: pageSchema, signal });
}

export const createCollection = (body: {
  name: string;
  description?: string | null;
  visibility: Visibility;
}) => apiFetch('/api/v1/collections', { method: 'POST', body, schema: collectionSummarySchema });

export const fetchCollection = (id: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/collections/${encodeURIComponent(id)}`, { schema: collectionSchema, signal });

export const updateCollection = (
  id: string,
  body: { name?: string; description?: string | null; visibility?: Visibility },
) =>
  apiFetch(`/api/v1/collections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: collectionSummarySchema,
  });

export const deleteCollection = (id: string) =>
  apiFetch(`/api/v1/collections/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: z.unknown(),
  });

export const replaceItems = (id: string, items: ItemRef[]) =>
  apiFetch(`/api/v1/collections/${encodeURIComponent(id)}/items`, {
    method: 'PUT',
    body: { items },
    schema: collectionSummarySchema,
  });

/** Moves the item at `from` to `to`; the same list when the move is out of range. */
export function moveItem(items: ItemRef[], from: number, to: number): ItemRef[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return next;
}
