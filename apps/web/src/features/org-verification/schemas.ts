import { z } from 'zod';

export const ORG_TYPES = ['park_admin', 'hut_keeper', 'guide', 'salvamont', 'club'] as const;
export type OrgType = (typeof ORG_TYPES)[number];
export const STATUSES = ['pending', 'approved', 'rejected'] as const;
export type OrgStatus = (typeof STATUSES)[number];
export type ScopeType = 'area' | 'poi';

/** The scope each organization type must name; `null` = none (same rule as the API). */
export const SCOPE_FOR: Record<OrgType, ScopeType | null> = {
  park_admin: 'area',
  hut_keeper: 'poi',
  guide: null,
  salvamont: 'area',
  club: 'area',
};

export const MAX_MESSAGE = 1000;

export const orgScopeSchema = z.object({
  type: z.enum(['area', 'poi']),
  id: z.string(),
  name: z.string().nullable(),
});

export const orgRequestSchema = z.object({
  id: z.string(),
  org_type: z.enum(ORG_TYPES),
  org_name: z.string(),
  scope: orgScopeSchema.nullable(),
  proof_url: z.string().nullable(),
  message: z.string().nullable(),
  status: z.enum(STATUSES),
  decided_at: z.string().nullable(),
  note: z.string().nullable(),
  created_at: z.string(),
});
export type OrgRequest = z.infer<typeof orgRequestSchema>;

export const orgRequestListSchema = z.object({ items: z.array(orgRequestSchema) });

export interface OrgRequestInput {
  org_type: OrgType;
  org_name: string;
  scope_type: ScopeType | null;
  scope_id: string | null;
  proof_url: string | null;
  message: string | null;
}

export const scopeHitSchema = z.object({
  type: z.string(),
  id: z.string(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
});
export const scopeSearchSchema = z.object({ items: z.array(scopeHitSchema) });
