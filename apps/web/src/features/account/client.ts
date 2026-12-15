import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import {
  accountMeSchema,
  emptySchema,
  type Preferences,
  preferencesSchema,
  sessionsSchema,
} from './schemas';

export const accountMeKey = ['account', 'me'] as const;
export const accountSessionsKey = ['account', 'sessions'] as const;
export const preferencesKey = ['account', 'notification-preferences'] as const;

export function fetchAccountMe(signal?: AbortSignal) {
  return apiFetch('/api/v1/auth/me', { schema: accountMeSchema, signal });
}

export function updateProfile(input: { display_name?: string; locale?: 'ro' | 'en' }) {
  return apiFetch('/api/v1/me', { method: 'PATCH', body: input, schema: accountMeSchema });
}

/** Session query that feeds the header menu; it carries the avatar, so it uses the account shape. */
export const headerMeKey = ['session', 'me', 'account'] as const;

/** Saves the chosen avatar id; `null` goes back to no avatar. Unknown ids get a 422. */
export function setAvatar(avatar: string | null) {
  return apiFetch('/api/v1/me/avatar', { method: 'PUT', body: { avatar }, schema: accountMeSchema });
}

export function changePassword(input: { current_password: string; new_password: string }) {
  return apiFetch('/api/v1/me/password', { method: 'POST', body: input, schema: emptySchema });
}

export function changeEmail(
  input: { new_email: string; password: string } | { new_email: string; confirm_email: string },
) {
  // 202 Accepted: whatever body comes back is not needed.
  return apiFetch('/api/v1/me/email', { method: 'POST', body: input, schema: z.unknown() });
}

export function fetchSessions(signal?: AbortSignal) {
  return apiFetch('/api/v1/me/sessions', { schema: sessionsSchema, signal });
}

export function revokeSession(id: string) {
  return apiFetch(`/api/v1/me/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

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
