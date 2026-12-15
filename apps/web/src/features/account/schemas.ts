import { z } from 'zod';

import { NAME_MAX, NAME_MIN, PASSWORD_MAX, PASSWORD_MIN } from '@/features/auth/constants';
import { meSchema } from '@/features/auth/schemas';

export { fieldErrors } from '@/features/auth/schemas';

/**
 * `Me` as the account pages read it. `has_password` is not in the contract yet (#111):
 * when the API leaves it out the account is treated as having a password.
 */
export const accountMeSchema = meSchema.extend({
  has_password: z.boolean().optional(),
  /** Id of the chosen drawing (see `avatars.ts`); missing or `null` means none chosen. */
  avatar: z.string().nullable().optional(),
});
export type AccountMe = z.infer<typeof accountMeSchema>;

export const sessionSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  last_seen_at: z.string().nullable(),
  user_agent: z.string().nullable(),
  current: z.boolean(),
});
export type AccountSession = z.infer<typeof sessionSchema>;

export const sessionsSchema = z.object({ items: z.array(sessionSchema) });

export const preferencesSchema = z.object({
  alerts_saved_trails: z.boolean(),
  trip_plan: z.boolean(),
  community_replies: z.boolean(),
  product_news: z.boolean(),
  channels: z.object({ push: z.boolean(), email: z.boolean() }),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const emptySchema = z.undefined();

// Messages are translation keys under `account.validation`.
const email = z.string().trim().min(1, 'email_required').email('email_invalid');

export const profileSchema = z.object({
  display_name: z.string().trim().min(NAME_MIN, 'name_length').max(NAME_MAX, 'name_length'),
});

export const passwordSchema = z.object({
  current_password: z.string().min(1, 'password_required'),
  new_password: z
    .string()
    .min(PASSWORD_MIN, 'password_length')
    .max(PASSWORD_MAX, 'password_length'),
});

export const emailWithPasswordSchema = z.object({
  new_email: email,
  password: z.string().min(1, 'password_required'),
});

export const emailWithConfirmSchema = z.object({
  new_email: email,
  confirm_email: email,
});
