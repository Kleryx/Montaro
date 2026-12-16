import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const MUTE_SCOPES = ['post', 'user', 'club'] as const;
export type MuteScope = (typeof MUTE_SCOPES)[number];

export const rulesStateSchema = z.object({
  version: z.number().int(),
  accepted: z.boolean(),
  accepted_version: z.number().int().nullable(),
  accepted_at: z.string().nullable(),
});
export type RulesState = z.infer<typeof rulesStateSchema>;

const blockSchema = z.object({ user_id: z.string(), blocked: z.boolean() });
const muteSchema = z.object({ scope: z.enum(MUTE_SCOPES), target_id: z.string(), muted: z.boolean() });

export const rulesKey = ['community', 'rules'] as const;

export function getRules(signal?: AbortSignal) {
  return apiFetch('/api/v1/community/rules', { schema: rulesStateSchema, signal });
}

/** `PUT /community/rules`: accepts this version and confirms the minimum age. */
export function acceptRules(version: number) {
  return apiFetch('/api/v1/community/rules', {
    method: 'PUT',
    body: { version, age_confirmed: true },
    schema: rulesStateSchema,
  });
}

export function setBlocked(userId: string, blocked: boolean) {
  return apiFetch(`/api/v1/community/blocks/${encodeURIComponent(userId)}`, {
    method: blocked ? 'PUT' : 'DELETE',
    schema: blockSchema,
  });
}

export function setMuted(scope: MuteScope, targetId: string, muted: boolean) {
  return apiFetch(
    `/api/v1/community/mutes/${scope}/${encodeURIComponent(targetId)}`,
    { method: muted ? 'PUT' : 'DELETE', schema: muteSchema },
  );
}
