import { z } from 'zod';

import { NAME_MAX, NAME_MIN, PASSWORD_MAX, PASSWORD_MIN } from './constants';

const roleSchema = z.object({
  role: z.string(),
  scope: z.object({ type: z.string(), id: z.string() }).nullable(),
});

/** `Me`, as returned by `GET /auth/me` and inside `{ user }`. */
export const meSchema = z.object({
  id: z.string(),
  email: z.string(),
  email_verified: z.boolean(),
  display_name: z.string(),
  locale: z.enum(['ro', 'en']),
  roles: z.array(roleSchema),
  created_at: z.string(),
  deletion_scheduled_at: z.string().nullable(),
  totp_enabled: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

export const authResponseSchema = z.object({ user: meSchema, token: z.string().optional() });
export const emptySchema = z.undefined();

/** The password was right but the account has two-step verification: a code is still needed. */
export const mfaRequiredSchema = z.object({ mfa_required: z.literal(true), mfa_token: z.string() });
export const loginResponseSchema = z.union([authResponseSchema, mfaRequiredSchema]);

// Messages are translation keys (namespace `auth`, group `validation`), resolved by the forms.
const email = z.string().trim().min(1, 'email_required').email('email_invalid');
const password = z
  .string()
  .min(PASSWORD_MIN, 'password_length')
  .max(PASSWORD_MAX, 'password_length');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'password_required'),
});

export const registerSchema = z.object({
  display_name: z.string().trim().min(NAME_MIN, 'name_length').max(NAME_MAX, 'name_length'),
  email,
  password,
  accepted_terms: z.literal(true, { error: 'terms_required' }),
});

export const forgotSchema = z.object({ email });

export const resetSchema = z.object({ password });

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

/** First validation message per field, or an empty object when the input is valid. */
export function fieldErrors<K extends string>(
  result: { success: true } | { success: false; error: z.ZodError },
): FieldErrors<K> {
  if (result.success) return {};
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key && !(key in errors)) errors[key] = issue.message;
  }
  return errors as FieldErrors<K>;
}
