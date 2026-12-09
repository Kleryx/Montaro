import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

import type { Condition } from './constants';
import { getQueue } from './queue';

export const REVIEW_KIND = 'review';
export const REPORT_KIND = 'trail-report';

const person = z.object({ id: z.string(), display_name: z.string() });
const reviewSchema = z.object({
  id: z.string(),
  author: person,
  rating: z.number(),
  text: z.string(),
  hiked_on: z.string(),
  helpful_count: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});
export const trailReportSchema = z.object({
  id: z.string(),
  author: person,
  hiked_on: z.string(),
  conditions: z.array(z.string()),
  text: z.string(),
  photos_count: z.number(),
  freshness: z.enum(['recent', 'older', 'old']),
  created_at: z.string(),
});
export type TrailReport = z.infer<typeof trailReportSchema>;

export interface ReviewBody {
  rating: number;
  text: string;
  hiked_on: string;
}

export interface ReportBody {
  hiked_on: string;
  conditions: Condition[];
  text: string;
}

/** `sent`: the server accepted it; `queued`: kept on the phone until there is a connection. */
export type SubmitOutcome = 'sent' | 'queued';

function isOfflineError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'network_error';
}

/** Creates or updates the review of the user; without a connection it joins the send queue. */
export async function submitReview(slug: string, body: ReviewBody): Promise<SubmitOutcome> {
  const path = `/api/v1/trails/${encodeURIComponent(slug)}/reviews/me`;
  try {
    await apiFetch(path, { method: 'PUT', body, schema: reviewSchema });
    return 'sent';
  } catch (error) {
    if (!isOfflineError(error)) throw error;
    getQueue().outbox.enqueue({
      kind: REVIEW_KIND,
      method: 'PUT',
      path,
      body,
      dedupeKey: `${REVIEW_KIND}:${slug}`,
    });
    return 'queued';
  }
}

/** Creates a conditions report without photos; without a connection it joins the send queue. */
export async function submitReport(slug: string, body: ReportBody): Promise<SubmitOutcome> {
  const path = `/api/v1/trails/${encodeURIComponent(slug)}/reports`;
  try {
    await apiFetch(path, { method: 'POST', body, schema: trailReportSchema });
    return 'sent';
  } catch (error) {
    if (!isOfflineError(error)) throw error;
    getQueue().outbox.enqueue({ kind: REPORT_KIND, method: 'POST', path, body });
    return 'queued';
  }
}
