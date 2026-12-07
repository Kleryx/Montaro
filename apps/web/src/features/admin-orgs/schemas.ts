import { z } from 'zod';

import { orgRequestSchema } from '../org-verification/schemas';

export const adminOrgRequestSchema = orgRequestSchema.extend({
  user: z.object({ id: z.string(), email: z.string(), display_name: z.string() }).nullable(),
  decided_by: z.string().nullable(),
  notified: z.boolean().nullable(),
});
export type AdminOrgRequest = z.infer<typeof adminOrgRequestSchema>;

export const adminOrgPageSchema = z.object({
  items: z.array(adminOrgRequestSchema),
  next_cursor: z.string().nullable(),
});

/** The role an approval grants, by organization type (same rule as the API). */
export const GRANTED_ROLE = {
  park_admin: 'park_admin',
  hut_keeper: 'hut_keeper',
  guide: 'guide',
  salvamont: 'editor',
  club: 'editor',
} as const;
