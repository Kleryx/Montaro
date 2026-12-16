import { z } from 'zod';

export const QUEUE_STATUSES = ['open', 'resolved'] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export const QUEUE_TYPES = [
  'review',
  'photo',
  'report',
  'hazard',
  'question',
  'answer',
  'marking_report',
  'post',
  'comment',
] as const;

export const BAN_DAYS = [0, 7, 30] as const;
export type BanDays = (typeof BAN_DAYS)[number];

export const NOTE_MAX = 500;

export const queueItemSchema = z.object({
  id: z.string(),
  target: z.object({ type: z.string(), id: z.string() }),
  flags_count: z.number().int().nonnegative(),
  reasons: z.array(z.string()),
  preview: z.object({
    text: z.string().nullable(),
    image_url: z.string().nullable(),
    author: z.object({ id: z.string(), display_name: z.string() }).nullable(),
  }),
  auto_hidden: z.boolean(),
  created_at: z.string(),
  status: z.enum(QUEUE_STATUSES),
});
export type QueueItem = z.infer<typeof queueItemSchema>;

export const queuePageSchema = z.object({
  items: z.array(queueItemSchema),
  next_cursor: z.string().nullable(),
});

export const decisionResultSchema = z.record(z.string(), z.unknown());

export type DecisionAction = 'approve' | 'hide' | 'delete' | 'warn';

export interface QueueFilters {
  status: QueueStatus;
  /** Empty means every type. */
  type: string;
}

export const DEFAULT_FILTERS: QueueFilters = { status: 'open', type: '' };
