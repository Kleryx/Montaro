import { z } from 'zod';

import { apiFetch } from '@/lib/api';

const authorSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  avatar: z.string().nullable().optional(),
});
export type FriendAuthor = z.infer<typeof authorSchema>;

export const RELATIONS = ['none', 'friend', 'request_sent', 'request_received'] as const;
export type Relation = (typeof RELATIONS)[number];

const itemSchema = z.object({
  user: authorSchema,
  handle: z.string().nullable().optional(),
  since: z.string(),
});
export type FriendItem = z.infer<typeof itemSchema>;

const pageSchema = z.object({ items: z.array(itemSchema), next_cursor: z.string().nullable() });

const userSchema = z.object({
  user: authorSchema,
  handle: z.string().nullable().optional(),
  relation: z.enum(RELATIONS),
  can_request: z.boolean(),
});
export type FriendUser = z.infer<typeof userSchema>;

const searchSchema = z.object({ items: z.array(userSchema) });

const suggestionsSchema = z.object({
  items: z.array(
    z.object({
      user: authorSchema,
      handle: z.string().nullable().optional(),
      mutual_follow: z.boolean(),
    }),
  ),
});
export type Suggestion = z.infer<typeof suggestionsSchema>['items'][number];

const friendshipSchema = z.object({
  user_id: z.string(),
  status: z.enum(['pending', 'accepted']),
  requested_by_me: z.boolean(),
});

const emptySchema = z.undefined();

const base = '/api/v1/community/friends';

export const friendsKey = ['community', 'friends'] as const;
export const friendsListKey = (q: string) => ['community', 'friends', 'list', q] as const;
export const receivedKey = ['community', 'friends', 'received'] as const;
export const sentKey = ['community', 'friends', 'sent'] as const;
export const suggestionsKey = ['community', 'friends', 'suggestions'] as const;
export const searchKey = (q: string) => ['community', 'friends', 'search', q] as const;

export const MIN_SEARCH = 2;

export function listFriends(q: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '100' });
  if (q) query.set('q', q);
  return apiFetch(`${base}?${query}`, { schema: pageSchema, signal });
}

export function listReceived(signal?: AbortSignal) {
  return apiFetch(`${base}/requests/received?limit=100`, { schema: pageSchema, signal });
}

export function listSent(signal?: AbortSignal) {
  return apiFetch(`${base}/requests/sent?limit=100`, { schema: pageSchema, signal });
}

export function searchPeople(q: string, signal?: AbortSignal) {
  return apiFetch(`${base}/search?q=${encodeURIComponent(q)}`, { schema: searchSchema, signal });
}

export function listSuggestions(signal?: AbortSignal) {
  return apiFetch(`${base}/suggestions`, { schema: suggestionsSchema, signal });
}

export function sendRequest(userId: string) {
  return apiFetch(`${base}/requests`, {
    method: 'POST',
    body: { user_id: userId },
    schema: friendshipSchema,
  });
}

export function acceptRequest(userId: string) {
  return apiFetch(`${base}/requests/${encodeURIComponent(userId)}/accept`, {
    method: 'POST',
    schema: friendshipSchema,
  });
}

export function declineRequest(userId: string) {
  return apiFetch(`${base}/requests/${encodeURIComponent(userId)}/decline`, {
    method: 'POST',
    schema: emptySchema,
  });
}

export function cancelRequest(userId: string) {
  return apiFetch(`${base}/requests/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

export function removeFriend(userId: string) {
  return apiFetch(`${base}/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}
