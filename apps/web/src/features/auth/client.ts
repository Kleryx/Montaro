import { apiFetch } from '@/lib/api';

import { TERMS_VERSION } from './constants';
import { authResponseSchema, emptySchema, loginResponseSchema, meSchema } from './schemas';

export const meQueryKey = ['session', 'me', 'full'] as const;

export function fetchMe(signal?: AbortSignal) {
  return apiFetch('/api/v1/auth/me', { schema: meSchema, signal });
}

export function register(input: {
  email: string;
  password: string;
  display_name: string;
  locale: 'ro' | 'en';
}) {
  return apiFetch('/api/v1/auth/register', {
    method: 'POST',
    body: { ...input, accepted_terms_version: TERMS_VERSION },
    schema: emptySchema,
  });
}

export function verifyEmail(token: string) {
  return apiFetch('/api/v1/auth/verify-email', {
    method: 'POST',
    body: { token },
    schema: authResponseSchema,
  });
}

export function resendVerification(email: string) {
  return apiFetch('/api/v1/auth/resend-verification', {
    method: 'POST',
    body: { email },
    schema: emptySchema,
  });
}

export function login(email: string, password: string) {
  return apiFetch('/api/v1/auth/login', {
    method: 'POST',
    body: { email, password },
    schema: loginResponseSchema,
  });
}

/** Second step of the login: a TOTP code or a recovery code, with the `mfa_token` of step one. */
export function loginMfa(mfaToken: string, code: string) {
  return apiFetch('/api/v1/auth/login/mfa', {
    method: 'POST',
    body: { mfa_token: mfaToken, code },
    schema: authResponseSchema,
  });
}

export function logout() {
  return apiFetch('/api/v1/auth/logout', { method: 'POST', schema: emptySchema });
}

export function forgotPassword(email: string) {
  return apiFetch('/api/v1/auth/password/forgot', {
    method: 'POST',
    body: { email },
    schema: emptySchema,
  });
}

export function resetPassword(token: string, password: string) {
  return apiFetch('/api/v1/auth/password/reset', {
    method: 'POST',
    body: { token, password },
    schema: emptySchema,
  });
}
