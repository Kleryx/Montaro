import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

export const MIN_QUESTION = 10;
export const MAX_QUESTION = 500;
export const MIN_ANSWER = 1;
export const MAX_ANSWER = 1000;

export const BADGES = ['park_admin', 'hut_keeper', 'guide'] as const;
export type Badge = (typeof BADGES)[number];

const authorSchema = z.object({ id: z.string(), display_name: z.string() });

export const answerSchema = z.object({
  id: z.string(),
  author: authorSchema,
  author_badge: z.enum(BADGES).nullable(),
  text: z.string(),
  created_at: z.string(),
});
export type QaAnswer = z.infer<typeof answerSchema>;

export const questionSchema = z.object({
  id: z.string(),
  author: authorSchema,
  text: z.string(),
  created_at: z.string(),
  answers: z.array(answerSchema),
});
export type QaQuestion = z.infer<typeof questionSchema>;

/** `GET /api/v1/trails/{slug}/questions`: newest first, with the answers of each question. */
export const questionPageSchema = z.object({
  items: z.array(questionSchema),
  next_cursor: z.string().nullable(),
});
export type QuestionPage = z.infer<typeof questionPageSchema>;

/** 204 answers have no body. */
const emptySchema = z.undefined();

export function questionsKey(slug: string) {
  return ['trail-qa', slug] as const;
}

export function fetchQuestions(
  slug: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<QuestionPage> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return apiFetch(
    `/api/v1/trails/${encodeURIComponent(slug)}/questions${query ? `?${query}` : ''}`,
    { schema: questionPageSchema, signal },
  );
}

export function askQuestion(slug: string, text: string): Promise<QaQuestion> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/questions`, {
    method: 'POST',
    body: { text },
    schema: questionSchema,
  });
}

export function answerQuestion(questionId: string, text: string): Promise<QaAnswer> {
  return apiFetch(`/api/v1/questions/${encodeURIComponent(questionId)}/answers`, {
    method: 'POST',
    body: { text },
    schema: answerSchema,
  });
}

export function deleteQuestion(questionId: string): Promise<undefined> {
  return apiFetch(`/api/v1/questions/${encodeURIComponent(questionId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

export function deleteAnswer(answerId: string): Promise<undefined> {
  return apiFetch(`/api/v1/answers/${encodeURIComponent(answerId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

const KNOWN_ERRORS = new Set([
  'email_not_verified',
  'rate_limited',
  'validation_error',
  'not_found',
  'forbidden',
  'trail_retired',
  'network_error',
  'csrf_failed',
]);

/** Key under `trail-qa.errors` for an API failure; unknown codes become `generic`. */
export function qaErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  if (KNOWN_ERRORS.has(error.code)) return error.code;
  if (error.status === 401) return 'unauthorized';
  return 'generic';
}
