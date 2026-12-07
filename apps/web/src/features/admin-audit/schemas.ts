import { z } from 'zod';

export const auditEntrySchema = z.object({
  id: z.string(),
  actor: z.object({ id: z.string(), display_name: z.string() }).nullable(),
  action: z.string(),
  target_type: z.string(),
  target_id: z.string().nullable(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  ip_prefix: z.string().nullable(),
  created_at: z.string(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditPageSchema = z.object({
  items: z.array(auditEntrySchema),
  next_cursor: z.string().nullable(),
});

export interface AuditFilters {
  actor_id: string;
  action: string;
  target_type: string;
  target_id: string;
  /** `YYYY-MM-DD` as typed in the date input; empty means no limit. */
  from: string;
  to: string;
}

export const EMPTY_FILTERS: AuditFilters = {
  actor_id: '',
  action: '',
  target_type: '',
  target_id: '',
  from: '',
  to: '',
};
