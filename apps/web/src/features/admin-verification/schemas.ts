import { z } from 'zod';

import { METHODS, verificationSchema } from '@/features/trail-verification/api';

export { METHODS };
export type { VerificationMethod } from '@/features/trail-verification/api';

/** `GET/PUT /api/v1/admin/trails/{slug}/verification`. */
export const adminVerificationSchema = verificationSchema.extend({
  note: z.string().nullable(),
  verified_by: z.string().nullable(),
});
export type AdminVerification = z.infer<typeof adminVerificationSchema>;

export const verifiedTrailSchema = adminVerificationSchema.extend({
  trail_id: z.string(),
  slug: z.string().nullable(),
  name: z.string().nullable(),
});
export type VerifiedTrail = z.infer<typeof verifiedTrailSchema>;

export const verifiedPageSchema = z.object({
  items: z.array(verifiedTrailSchema),
  next_cursor: z.string().nullable().optional(),
});

export const trailSearchSchema = z.object({
  items: z.array(
    z.object({
      type: z.string(),
      id: z.string(),
      slug: z.string().nullable().optional(),
      name: z.string(),
      subtitle: z.string().nullable().optional(),
    }),
  ),
});
export type TrailHit = z.infer<typeof trailSearchSchema>['items'][number];

export interface VerificationInput {
  method: (typeof METHODS)[number];
  source_url: string | null;
  note: string | null;
  verified_at: string;
}
