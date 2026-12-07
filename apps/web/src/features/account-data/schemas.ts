import { z } from 'zod';

export const EXPORT_STATUSES = ['queued', 'running', 'ready', 'failed', 'expired'] as const;

export const exportItemSchema = z.object({
  id: z.string(),
  status: z.enum(EXPORT_STATUSES),
  created_at: z.string(),
  expires_at: z.string().nullable(),
  download_url: z.string().nullable(),
});
export type ExportItem = z.infer<typeof exportItemSchema>;

export const exportsSchema = z.object({ items: z.array(exportItemSchema) });

export const exportRequestSchema = z.object({
  export_id: z.string(),
  status: z.enum(EXPORT_STATUSES),
});

export const deletionSchema = z.object({ scheduled_deletion_at: z.string() });

/** 204 answers have no body. */
export const emptySchema = z.undefined();
