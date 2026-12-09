import { z } from 'zod';

export const NOTE_TYPES = ['bug', 'idea', 'other'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const NOTE_STATUSES = ['nou', 'preluat', 'rezolvat', 'respins'] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

const contextSchema = z.object({
  locale: z.string().nullable().optional(),
  theme: z.string().nullable().optional(),
  viewport: z.string().nullable().optional(),
  user_agent: z.string().nullable().optional(),
});

export const feedbackNoteSchema = z.object({
  id: z.string(),
  type: z.enum(NOTE_TYPES),
  text: z.string(),
  url: z.string(),
  page_title: z.string().nullable(),
  context: contextSchema,
  author: z.object({ id: z.string(), display_name: z.string().nullable() }),
  status: z.enum(NOTE_STATUSES),
  issue_url: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type FeedbackNote = z.infer<typeof feedbackNoteSchema>;

export const feedbackNotePageSchema = z.object({
  items: z.array(feedbackNoteSchema),
  next_cursor: z.string().nullable(),
});

export interface FeedbackNoteInput {
  type: NoteType;
  text: string;
  url: string;
  page_title: string | null;
  context: z.infer<typeof contextSchema>;
}
