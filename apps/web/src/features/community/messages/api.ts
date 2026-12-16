import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const MAX_MESSAGE = 2000;
export const MAX_GROUP_MEMBERS = 12;

const authorSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  avatar: z.string().nullable().optional(),
});
export type ChatAuthor = z.infer<typeof authorSchema>;

export const ANSWERS = ['yes', 'maybe', 'no'] as const;
export type Answer = (typeof ANSWERS)[number];

const attachmentSchema = z.object({
  kind: z.enum(['trail', 'plan', 'photo']),
  id: z.string(),
  name: z.string().nullable(),
  slug: z.string().nullable(),
  thumb_url: z.string().nullable(),
  available: z.boolean(),
});
export type Attachment = z.infer<typeof attachmentSchema>;

const messageSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  author: authorSchema,
  kind: z.enum(['text', 'join']),
  text: z.string(),
  attachment: attachmentSchema.nullable(),
  responses: z.array(z.object({ user: authorSchema, answer: z.enum(ANSWERS), at: z.string() })),
  my_answer: z.enum(ANSWERS).nullable(),
  mine: z.boolean(),
  created_at: z.string(),
});
export type ChatMessage = z.infer<typeof messageSchema>;

const conversationSchema = z.object({
  id: z.string(),
  kind: z.enum(['direct', 'group', 'club']),
  title: z.string().nullable(),
  club: z.object({ id: z.string(), name: z.string() }).nullable(),
  members: z.array(authorSchema),
  member_count: z.number(),
  last_message: z
    .object({
      author_id: z.string(),
      text: z.string(),
      has_attachment: z.boolean(),
      created_at: z.string(),
    })
    .nullable(),
  unread: z.boolean(),
  can_write: z.boolean(),
  created_at: z.string(),
  last_message_at: z.string(),
});
export type Conversation = z.infer<typeof conversationSchema>;

const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_cursor: z.string().nullable() });

const emptySchema = z.undefined();

export const conversationsKey = ['community', 'conversations'] as const;
export const conversationKey = (id: string) => ['community', 'conversation', id] as const;
export const messagesKey = (id: string) => ['community', 'messages', id] as const;

const base = '/api/v1/community/conversations';

export function listConversations(signal?: AbortSignal) {
  return apiFetch(`${base}?limit=50`, { schema: pageOf(conversationSchema), signal });
}

export function getConversation(id: string, signal?: AbortSignal) {
  return apiFetch(`${base}/${encodeURIComponent(id)}`, { schema: conversationSchema, signal });
}

export type NewConversation =
  | { kind: 'direct'; user_id: string }
  | { kind: 'group'; member_ids: string[]; title: string }
  | { kind: 'club'; club_id: string };

export function openConversation(body: NewConversation) {
  return apiFetch(base, { method: 'POST', body, schema: conversationSchema });
}

export function listMessages(id: string, cursor: string | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '30' });
  if (cursor) query.set('cursor', cursor);
  return apiFetch(`${base}/${encodeURIComponent(id)}/messages?${query}`, {
    schema: pageOf(messageSchema),
    signal,
  });
}

export interface NewMessage {
  text: string;
  attachment: { kind: Attachment['kind']; id: string } | null;
  join: boolean;
}

export function sendMessage(id: string, body: NewMessage) {
  return apiFetch(`${base}/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    body,
    schema: messageSchema,
  });
}

export function deleteMessage(id: string, messageId: string) {
  return apiFetch(`${base}/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

export function answerMessage(id: string, messageId: string, answer: Answer) {
  return apiFetch(
    `${base}/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/response`,
    { method: 'PUT', body: { answer }, schema: messageSchema },
  );
}

export const REPORT_REASONS = ['spam', 'offensive', 'personal_data', 'dangerous_advice', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export function reportMessage(id: string, messageId: string, reason: ReportReason) {
  return apiFetch(
    `${base}/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/report`,
    {
      method: 'POST',
      body: { reason },
      schema: z.object({ message_id: z.string(), reported: z.boolean() }),
    },
  );
}

export function markRead(id: string) {
  return apiFetch(`${base}/${encodeURIComponent(id)}/read`, {
    method: 'PUT',
    schema: z.object({ conversation_id: z.string(), read_at: z.string() }),
  });
}

export function leaveConversation(id: string) {
  return apiFetch(`${base}/${encodeURIComponent(id)}/leave`, { method: 'POST', schema: emptySchema });
}

// --- what can be chosen: people, plans, trails ---------------------------------------

export const followingSchema = pageOf(z.object({ user: authorSchema, since: z.string() }));
export function listFollowing(signal?: AbortSignal) {
  return apiFetch('/api/v1/community/following?limit=100', { schema: followingSchema, signal });
}

export function listMyPlans(signal?: AbortSignal) {
  return apiFetch('/api/v1/plans?limit=50', {
    schema: pageOf(z.object({ id: z.string(), name: z.string() })),
    signal,
  });
}

export function searchTrails(q: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/trails?q=${encodeURIComponent(q)}&limit=8`, {
    schema: pageOf(z.object({ id: z.string(), name: z.string() })),
    signal,
  });
}

export function getMyId(signal?: AbortSignal) {
  return apiFetch('/api/v1/auth/me', { schema: z.object({ id: z.string() }), signal });
}

/** The caller's own photos of the community grid (public photos of posts). */
export function listMyPhotos(userId: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/community/photos?user_id=${encodeURIComponent(userId)}&limit=12`, {
    schema: pageOf(
      z.object({
        id: z.string(),
        alt_text: z.string().nullable(),
        urls: z.object({ thumb_400: z.string() }),
      }),
    ),
    signal,
  });
}

// --- unread counter of the top bar (#1375) --------------------------------------------------

/** `total` is the sum of the counts, each capped at 99 by the API. */
export const unreadSchema = z.object({
  total: z.number().int().nonnegative(),
  conversations: z.array(z.object({ conversation_id: z.string(), count: z.number().int().nonnegative() })),
});
export type UnreadCounts = z.infer<typeof unreadSchema>;

export const unreadKey = ['community', 'messages-unread'] as const;

export function fetchUnreadCount(signal?: AbortSignal) {
  return apiFetch('/api/v1/community/messages/unread-count', { schema: unreadSchema, signal });
}
