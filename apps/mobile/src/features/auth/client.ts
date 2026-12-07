import { z } from 'zod';

import { ApiError, apiFetch, clearToken, getToken, setToken } from '@/lib/api';

import { TERMS_VERSION } from './config';

export const meSchema = z.object({
  id: z.string(),
  email: z.string(),
  email_verified: z.boolean(),
  display_name: z.string(),
  locale: z.string(),
  roles: z.array(
    z.object({
      role: z.string(),
      scope: z.object({ type: z.string(), id: z.string() }).nullable(),
    }),
  ),
  created_at: z.string(),
  deletion_scheduled_at: z.string().nullable(),
  totp_enabled: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

const sessionSchema = z.object({ user: meSchema, token: z.string().min(1) });
const emptySchema = z.unknown();

/** Opens a session and keeps only its token, in secure storage (never the password). */
async function startSession(path: string, body: Record<string, unknown>): Promise<Me> {
  const { user, token } = await apiFetch(path, { method: 'POST', body, schema: sessionSchema });
  await setToken(token);
  return user;
}

export function login(email: string, password: string): Promise<Me> {
  return startSession('/api/v1/auth/login', { email, password });
}

export function signInWithGoogle(idToken: string): Promise<Me> {
  return startSession('/api/v1/auth/oauth/google/token', { id_token: idToken });
}

export function signInWithApple(identityToken: string, fullName: string | null): Promise<Me> {
  return startSession('/api/v1/auth/oauth/apple/token', {
    identity_token: identityToken,
    full_name: fullName,
  });
}

export interface RegisterInput {
  email: string;
  password: string;
  display_name: string;
  locale: 'ro' | 'en';
}

export async function register(input: RegisterInput): Promise<void> {
  await apiFetch('/api/v1/auth/register', {
    method: 'POST',
    body: { ...input, accepted_terms_version: TERMS_VERSION },
    schema: emptySchema,
  });
}

export async function resendVerification(email: string): Promise<void> {
  await apiFetch('/api/v1/auth/resend-verification', {
    method: 'POST',
    body: { email },
    schema: emptySchema,
  });
}

/** The signed-in user, or `null` without a valid session (an expired token is forgotten). */
export async function fetchMe(): Promise<Me | null> {
  if (!(await getToken())) return null;
  try {
    return await apiFetch('/api/v1/auth/me', { schema: meSchema });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await clearToken();
      return null;
    }
    throw error;
  }
}

/**
 * Revokes the session on the server, then forgets the token. A session the server no longer
 * knows (401) counts as closed; any other failure keeps the token so the user can retry.
 */
export async function logout(): Promise<void> {
  try {
    await apiFetch('/api/v1/auth/logout', { method: 'POST', schema: emptySchema });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  await clearToken();
}
