import { z } from 'zod';

export const PROVIDERS = ['strava', 'garmin', 'suunto', 'coros', 'polar', 'wahoo'] as const;
export type Provider = (typeof PROVIDERS)[number];

export const INTEGRATION_STATUSES = ['active', 'error', 'revoked'] as const;

export const integrationSchema = z.object({
  provider: z.enum(PROVIDERS),
  name: z.string(),
  enabled: z.boolean(),
  connected: z.boolean(),
  status: z.enum(INTEGRATION_STATUSES).nullable(),
  last_sync_at: z.string().nullable(),
  last_error: z.string().nullable(),
});
export type Integration = z.infer<typeof integrationSchema>;

export const integrationsSchema = z.object({ items: z.array(integrationSchema) });

/** `202` may come with or without a body; nothing in it is needed. */
export const acceptedSchema = z.unknown();

/** 204 answers have no body. */
export const emptySchema = z.undefined();

export function isProvider(value: unknown): value is Provider {
  return typeof value === 'string' && (PROVIDERS as readonly string[]).includes(value);
}
