import { z } from 'zod';

import { planBadgeSchema } from '@/features/billing/SupporterBadge';
import { apiFetch } from '@/lib/api';

export const REVIEWS_PAGE_SIZE = 10;
export const MAX_TEXT_LENGTH = 2000;

export type ReviewSort = 'recent' | 'helpful';

export const reviewSchema = z.object({
  id: z.string(),
  author: z.object({
    id: z.string(),
    display_name: z.string(),
    badge: planBadgeSchema.nullable().optional(),
  }),
  rating: z.number().int().min(1).max(5),
  text: z.string(),
  hiked_on: z.string(),
  helpful_count: z.number().int().min(0),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Review = z.infer<typeof reviewSchema>;

export const summarySchema = z.object({
  count: z.number().int().min(0),
  /** `null` when there are no reviews. */
  average: z.number().nullable(),
  distribution: z.record(z.string(), z.number().int().min(0)),
});
export type ReviewSummary = z.infer<typeof summarySchema>;

export const reviewsPageSchema = z.object({
  items: z.array(reviewSchema),
  next_cursor: z.string().nullable(),
  summary: summarySchema,
});
export type ReviewsPage = z.infer<typeof reviewsPageSchema>;

const helpfulSchema = z.object({ helpful_count: z.number().int().min(0) });
const emptySchema = z.unknown();

export interface ReviewInput {
  rating: number;
  text: string;
  hiked_on: string;
}

export function reviewsKey(slug: string, sort: ReviewSort) {
  return ['trail-reviews', slug, sort] as const;
}

const base = (slug: string) => `/api/v1/trails/${encodeURIComponent(slug)}/reviews`;

export function fetchReviews(
  slug: string,
  sort: ReviewSort,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<ReviewsPage> {
  const params = new URLSearchParams({ limit: String(REVIEWS_PAGE_SIZE), sort });
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`${base(slug)}?${params.toString()}`, { schema: reviewsPageSchema, signal });
}

export const saveMyReview = (slug: string, input: ReviewInput) =>
  apiFetch(`${base(slug)}/me`, { method: 'PUT', body: input, schema: reviewSchema });

export const deleteMyReview = (slug: string) =>
  apiFetch(`${base(slug)}/me`, { method: 'DELETE', schema: emptySchema });

export const markHelpful = (id: string) =>
  apiFetch(`/api/v1/reviews/${encodeURIComponent(id)}/helpful`, {
    method: 'POST',
    schema: helpfulSchema,
  });

const translationSchema = z.object({
  text: z.string(),
  provider: z.string(),
  cached: z.boolean(),
});
export type Translation = z.infer<typeof translationSchema>;

/** Machine translation of one review into `to`, on the reader's request. */
export const translateReview = (id: string, to: 'ro' | 'en') =>
  apiFetch('/api/v1/translate', {
    method: 'POST',
    body: { target_type: 'review', target_id: id, to },
    schema: translationSchema,
  });
