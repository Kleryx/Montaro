import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const MUTE_SCOPES = ['post', 'user', 'club'] as const;
export type MuteScope = (typeof MUTE_SCOPES)[number];

const blockSchema = z.object({ user_id: z.string(), blocked: z.boolean() });
const muteSchema = z.object({
  scope: z.enum(MUTE_SCOPES),
  target_id: z.string(),
  muted: z.boolean(),
});

export function setBlocked(userId: string, blocked: boolean) {
  return apiFetch(`/api/v1/community/blocks/${encodeURIComponent(userId)}`, {
    method: blocked ? 'PUT' : 'DELETE',
    schema: blockSchema,
  });
}

export function setMuted(scope: MuteScope, targetId: string, muted: boolean) {
  return apiFetch(`/api/v1/community/mutes/${scope}/${encodeURIComponent(targetId)}`, {
    method: muted ? 'PUT' : 'DELETE',
    schema: muteSchema,
  });
}
