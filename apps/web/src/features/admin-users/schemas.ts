import { z } from 'zod';

export const ROLE_NAMES = [
  'moderator',
  'editor',
  'admin',
  'park_admin',
  'hut_keeper',
  'guide',
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const scopeSchema = z.object({ type: z.enum(['area', 'poi']), id: z.string() });
export type Scope = z.infer<typeof scopeSchema>;

export const roleGrantSchema = z.object({
  role: z.enum(ROLE_NAMES),
  scope: scopeSchema.nullable(),
});
export type RoleGrant = z.infer<typeof roleGrantSchema>;

export const adminUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  display_name: z.string(),
  created_at: z.string(),
  roles: z.array(roleGrantSchema),
  banned_until: z.string().nullable(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const userPageSchema = z.object({
  items: z.array(adminUserSchema),
  next_cursor: z.string().nullable(),
});

export const searchHitSchema = z.object({
  type: z.string(),
  id: z.string(),
  name: z.string(),
  subtitle: z.string().nullable().optional(),
});
export type SearchHit = z.infer<typeof searchHitSchema>;
export const searchSchema = z.object({ items: z.array(searchHitSchema) });
