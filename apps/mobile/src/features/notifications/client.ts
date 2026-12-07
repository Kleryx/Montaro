import { z } from 'zod';

import { apiFetch } from '@/lib/api';
import type { Locale } from '@/lib/i18n';

export type PushPlatform = 'ios' | 'android';

const emptySchema = z.unknown();

export const preferencesSchema = z.object({
  alerts_saved_trails: z.boolean(),
  trip_plan: z.boolean(),
  community_replies: z.boolean(),
  product_news: z.boolean(),
  channels: z.object({ push: z.boolean(), email: z.boolean() }),
});
export type NotificationPreferences = z.infer<typeof preferencesSchema>;
export type PreferencesPatch = Partial<Omit<NotificationPreferences, 'channels'>> & {
  channels?: Partial<NotificationPreferences['channels']>;
};

/** Tells the API that this device receives push notifications for the signed-in user. */
export async function registerDevice(
  expoPushToken: string,
  platform: PushPlatform,
  locale: Locale,
): Promise<void> {
  await apiFetch('/api/v1/me/devices', {
    method: 'POST',
    body: { expo_push_token: expoPushToken, platform, locale },
    schema: emptySchema,
  });
}

export async function deleteDevice(expoPushToken: string): Promise<void> {
  await apiFetch(`/api/v1/me/devices/${encodeURIComponent(expoPushToken)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

export function fetchPreferences(): Promise<NotificationPreferences> {
  return apiFetch('/api/v1/me/notification-preferences', { schema: preferencesSchema });
}

export function updatePreferences(patch: PreferencesPatch): Promise<NotificationPreferences> {
  return apiFetch('/api/v1/me/notification-preferences', {
    method: 'PATCH',
    body: patch,
    schema: preferencesSchema,
  });
}
