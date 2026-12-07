'use client';

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

const roleSchema = z.object({
  role: z.string(),
  scope: z.object({ type: z.string(), id: z.string() }).nullable().optional(),
});

export const adminMeSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  roles: z.array(roleSchema),
});
export type AdminMe = z.infer<typeof adminMeSchema>;

export const adminMeKey = ['admin', 'me'] as const;

async function fetchAdminMe(signal?: AbortSignal): Promise<AdminMe | null> {
  try {
    return await apiFetch('/api/v1/auth/me', { schema: adminMeSchema, signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** The logged-in user with the roles that decide what the administration shows. */
export function useAdminMe() {
  return useQuery({ queryKey: adminMeKey, queryFn: ({ signal }) => fetchAdminMe(signal) });
}
