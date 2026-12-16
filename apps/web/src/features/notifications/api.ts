import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const CATEGORIES = ['achievements', 'messages', 'community', 'alerts', 'plans', 'system'] as const;
export type Category = (typeof CATEGORIES)[number];

/** The filters of the page: everything, only the unread, or one category. */
export const FILTERS = ['all', 'unread', 'achievements', 'messages', 'community', 'alerts', 'plans'] as const;
export type Filter = (typeof FILTERS)[number];

const localized = z.record(z.string(), z.string());

export const notificationSchema = z.object({
  id: z.string(),
  kind: z.string(),
  category: z.enum(CATEGORIES),
  title: localized,
  body: localized,
  url: z.string(),
  count: z.number().default(1),
  created_at: z.string(),
  read_at: z.string().nullable().default(null),
});
export type Notification = z.infer<typeof notificationSchema>;

const pageSchema = z.object({
  items: z.array(notificationSchema),
  next_cursor: z.string().nullable().default(null),
});
export type NotificationsPage = z.infer<typeof pageSchema>;

const unreadSchema = z.object({ unread: z.number() });
const noContent = z.undefined();

export const inboxKey = ['notifications', 'inbox'] as const;
export const unreadKey = ['notifications', 'unread'] as const;
export const menuKey = ['notifications', 'menu'] as const;
export const preferencesKey = ['notifications', 'preferences'] as const;

export const MENU_SIZE = 10;
export const PAGE_SIZE = 20;

export function listNotifications(
  options: { unread?: boolean; cursor?: string | null; limit?: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ limit: String(options.limit ?? PAGE_SIZE) });
  if (options.unread) params.set('unread', 'true');
  if (options.cursor) params.set('cursor', options.cursor);
  return apiFetch(`/api/v1/me/notifications?${params.toString()}`, { schema: pageSchema, signal });
}

export function fetchUnread(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/notifications/unread-count', { schema: unreadSchema, signal });
}

export function markRead(id: string) {
  return apiFetch(`/api/v1/me/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
    schema: noContent,
  });
}

export function markAllRead() {
  return apiFetch('/api/v1/me/notifications/read-all', { method: 'POST', schema: noContent });
}

export function deleteNotification(id: string) {
  return apiFetch(`/api/v1/me/notifications/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: noContent,
  });
}

// --- preferences (the account form reads the same endpoint, but keeps only the older fields) ---

export const preferencesSchema = z.object({
  alerts_saved_trails: z.boolean(),
  trip_plan: z.boolean(),
  community_replies: z.boolean(),
  achievements: z.boolean(),
  product_news: z.boolean(),
  channels: z.object({ push: z.boolean(), email: z.boolean(), in_app: z.boolean() }),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export function fetchPreferences(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/notification-preferences', { schema: preferencesSchema, signal });
}

export function updatePreferences(input: Preferences) {
  return apiFetch('/api/v1/me/notification-preferences', {
    method: 'PATCH',
    body: input,
    schema: preferencesSchema,
  });
}

/** The text of a notification in the user's language; `null` when it has neither. */
export function pick(texts: Record<string, string>, locale: string): string | null {
  return texts[locale] ?? texts.ro ?? texts.en ?? null;
}

/** Only a path inside the site is a link; anything else is not trusted. */
export function safePath(url: string): string | null {
  return url.startsWith('/') && !url.startsWith('//') ? url : null;
}
