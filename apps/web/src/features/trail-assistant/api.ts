import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const MIN_QUESTION = 5;
export const MAX_QUESTION = 300;

export const FACT_FIELDS = ['trail', 'elevation', 'steepest', 'pois'] as const;

export const askResponseSchema = z.object({
  answer: z.string(),
  used_fields: z.array(z.enum(FACT_FIELDS)),
  refused: z.boolean(),
});
export type AskResponse = z.infer<typeof askResponseSchema>;

export function askAboutTrail(
  slug: string,
  question: string,
  locale: 'ro' | 'en',
): Promise<AskResponse> {
  return apiFetch(`/api/v1/trails/${encodeURIComponent(slug)}/ask`, {
    method: 'POST',
    body: { question, locale },
    schema: askResponseSchema,
  });
}
