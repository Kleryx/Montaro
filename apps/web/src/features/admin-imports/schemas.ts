import { z } from 'zod';

export const KINDS = ['osm', 'dem', 'tiles', 'transit', 'routing'] as const;
export type Kind = (typeof KINDS)[number];
export const STATUSES = ['running', 'succeeded', 'failed', 'aborted'] as const;
export type Status = (typeof STATUSES)[number];
export const SEVERITIES = ['error', 'warning', 'info'] as const;
export type Severity = (typeof SEVERITIES)[number];

const issueCountsSchema = z.object({
  info: z.number(),
  warning: z.number(),
  error: z.number(),
});

export const runSchema = z.object({
  id: z.string(),
  kind: z.enum(KINDS),
  status: z.enum(STATUSES),
  started_at: z.string(),
  finished_at: z.string().nullable(),
  source_date: z.string().nullable(),
  error: z.string().nullable(),
  main_stats: z.record(z.string(), z.unknown()),
  issue_counts: issueCountsSchema,
});
export type Run = z.infer<typeof runSchema>;

export const runPageSchema = z.object({
  items: z.array(runSchema),
  next_cursor: z.string().nullable(),
});

export const runDetailSchema = runSchema.extend({
  source_url: z.string().nullable(),
  source_checksum: z.string().nullable(),
  stats: z.record(z.string(), z.unknown()),
  issue_codes: z.array(z.string()),
});
export type RunDetail = z.infer<typeof runDetailSchema>;

export const issueSchema = z.object({
  id: z.string(),
  severity: z.enum(SEVERITIES),
  code: z.string(),
  osm_type: z.string().nullable(),
  osm_id: z.number().nullable(),
  trail_id: z.string().nullable(),
  trail: z.object({ id: z.string(), slug: z.string(), name: z.string().nullable() }).nullable(),
  details: z.record(z.string(), z.unknown()).nullable(),
  created_at: z.string(),
});
export type Issue = z.infer<typeof issueSchema>;

export const issuePageSchema = z.object({
  items: z.array(issueSchema),
  next_cursor: z.string().nullable(),
});

export const reportSchema = z.object({ run_id: z.string(), markdown: z.string() });
