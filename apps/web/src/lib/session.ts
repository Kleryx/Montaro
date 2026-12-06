'use client';

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { ApiError, apiFetch } from './api';

export const sessionUserSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  locale: z.enum(['ro', 'en']),
});

export type SessionUser = z.infer<typeof sessionUserSchema>;
export type SessionStatus = 'loading' | 'authenticated' | 'anonymous';

export const sessionQueryKey = ['session', 'me'] as const;

export async function fetchSessionUser(signal?: AbortSignal): Promise<SessionUser | null> {
  try {
    return await apiFetch('/api/v1/auth/me', { schema: sessionUserSchema, signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useSession(): {
  user: SessionUser | null;
  status: SessionStatus;
  error: Error | null;
} {
  const query = useQuery({
    queryKey: sessionQueryKey,
    queryFn: ({ signal }) => fetchSessionUser(signal),
  });
  if (query.isPending) return { user: null, status: 'loading', error: null };
  if (query.data) return { user: query.data, status: 'authenticated', error: null };
  return { user: null, status: 'anonymous', error: query.error };
}
