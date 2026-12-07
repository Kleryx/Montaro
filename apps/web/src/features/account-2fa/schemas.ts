import { z } from 'zod';

export const setupSchema = z.object({ secret: z.string(), otpauth_url: z.string() });
export type Setup = z.infer<typeof setupSchema>;

export const recoveryCodesSchema = z.object({ recovery_codes: z.array(z.string()) });
export const emptySchema = z.undefined();

/** What the user types for the code of the app: six digits, spaces allowed. */
export const TOTP_PATTERN = /^\d{6}$/;

export function stripSpaces(value: string): string {
  return value.replace(/\s+/g, '');
}
