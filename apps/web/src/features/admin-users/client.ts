import { apiFetch } from '@/lib/api';

import { adminUserSchema, type RoleGrant, searchSchema, userPageSchema } from './schemas';

export const usersKey = (q: string) => ['admin', 'users', q] as const;

export function listUsers(q: string, cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return apiFetch(`/api/v1/admin/users${query ? `?${query}` : ''}`, {
    schema: userPageSchema,
    signal,
  });
}

export function putRoles(userId: string, roles: RoleGrant[]) {
  return apiFetch(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles`, {
    method: 'PUT',
    body: { roles },
    schema: adminUserSchema,
  });
}

export function searchScopes(type: 'area' | 'poi', q: string, signal?: AbortSignal) {
  return apiFetch(`/api/v1/search?q=${encodeURIComponent(q)}&types=${type}&limit=8`, {
    schema: searchSchema,
    signal,
  });
}
