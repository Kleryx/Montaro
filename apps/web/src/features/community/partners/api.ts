import { ApiError, apiFetch } from '@/lib/api';

import { emptySchema } from '../schemas';
import {
  joinRequestPageSchema,
  joinRequestSchema,
  journalEntrySchema,
  journalPageSchema,
  type TourLevel,
  tourPageSchema,
  tourSchema,
  thanksMineSchema,
  thanksOfUserSchema,
  thanksStateSchema,
  thanksStatusListSchema,
} from './schemas';

const BASE = '/api/v1/community';
const enc = encodeURIComponent;
export const TOURS_LIMIT = 20;

export const toursKey = ['community', 'tours'] as const;
export const tourKey = (id: string) => ['community', 'tours', 'one', id] as const;

function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export interface TourFilter {
  scope: 'open' | 'mine';
  level: TourLevel | null;
}

export const fetchTours = (filter: TourFilter, cursor: string | null, signal?: AbortSignal) =>
  apiFetch(
    `${BASE}/tours${query({ scope: filter.scope, level: filter.level, cursor, limit: TOURS_LIMIT })}`,
    { schema: tourPageSchema, signal },
  );

export const fetchTour = (id: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/tours/${enc(id)}`, { schema: tourSchema, signal });

export interface CreateTourBody {
  trail_id: string;
  day: string;
  level: TourLevel;
  spots: number;
  text: string;
  meeting_place: string | null;
  visibility: 'public' | 'followers';
}

export const createTour = (body: CreateTourBody) =>
  apiFetch(`${BASE}/tours`, { method: 'POST', body, schema: tourSchema });

export const patchTour = (
  id: string,
  body: Partial<{
    status: 'open' | 'closed' | 'cancelled';
    journal_enabled: boolean;
    text: string;
    meeting_place: string | null;
    spots: number;
  }>,
) => apiFetch(`${BASE}/tours/${enc(id)}`, { method: 'PATCH', body, schema: tourSchema });

export const deleteTour = (id: string) =>
  apiFetch(`${BASE}/tours/${enc(id)}`, { method: 'DELETE', schema: emptySchema });

export const requestJoin = (id: string, message: string) =>
  apiFetch(`${BASE}/tours/${enc(id)}/requests`, {
    method: 'POST',
    body: { message },
    schema: tourSchema,
  });

export const withdrawRequest = (id: string) =>
  apiFetch(`${BASE}/tours/${enc(id)}/requests/me`, { method: 'DELETE', schema: tourSchema });

export const fetchRequests = (id: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/tours/${enc(id)}/requests?limit=100`, {
    schema: joinRequestPageSchema,
    signal,
  });

export const decideRequest = (id: string, requestId: string, status: 'accepted' | 'declined') =>
  apiFetch(`${BASE}/tours/${enc(id)}/requests/${enc(requestId)}`, {
    method: 'PUT',
    body: { status },
    schema: joinRequestSchema,
  });

export const fetchJournal = (id: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/tours/${enc(id)}/journal?limit=100`, { schema: journalPageSchema, signal });

export interface JournalBody {
  text: string;
  photos: {
    upload_id: string;
    caption: string | null;
    alt_text: string | null;
    place: null;
    own_content: true;
  }[];
}

export const addJournalEntry = (id: string, body: JournalBody) =>
  apiFetch(`${BASE}/tours/${enc(id)}/journal`, {
    method: 'POST',
    body,
    schema: journalEntrySchema,
  });

export const deleteJournalEntry = (id: string, entryId: string) =>
  apiFetch(`${BASE}/tours/${enc(id)}/journal/${enc(entryId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

// --- Thank you, hiker -------------------------------------------------------------------------

export const thanksStatusKey = (ids: string[]) => ['community', 'thanks', 'status', ids] as const;
export const thanksMineKey = ['community', 'thanks', 'me'] as const;
export const thanksUserKey = (id: string) => ['community', 'thanks', 'user', id] as const;

export const fetchThanksStatus = (ids: string[], signal?: AbortSignal) =>
  apiFetch(`${BASE}/thanks/status?${ids.map((id) => `report_ids=${enc(id)}`).join('&')}`, {
    schema: thanksStatusListSchema,
    signal,
  });

export const giveThanks = (reportId: string) =>
  apiFetch(`${BASE}/thanks`, {
    method: 'POST',
    body: { report_id: reportId, kind: 'trail' },
    schema: thanksStateSchema,
  });

export const takeThanksBack = (reportId: string) =>
  apiFetch(`${BASE}/thanks/${enc(reportId)}`, { method: 'DELETE', schema: thanksStateSchema });

export const fetchMyThanks = (signal?: AbortSignal) =>
  apiFetch(`${BASE}/thanks/me`, { schema: thanksMineSchema, signal });

export const setThanksOnProfile = (show: boolean) =>
  apiFetch(`${BASE}/thanks/settings`, {
    method: 'PUT',
    body: { show_on_profile: show },
    schema: thanksMineSchema,
  });

export const fetchThanksOfUser = (id: string, signal?: AbortSignal) =>
  apiFetch(`${BASE}/thanks/users/${enc(id)}`, { schema: thanksOfUserSchema, signal });

/** The message key under `partners.errors.*` for a failed request; never a made-up success. */
export function errorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'unauthorized';
    if (error.status === 404) return 'not_found';
    if (error.status === 429) return 'rate_limited';
    const known = [
      'validation_error',
      'tour_full',
      'tour_closed',
      'tour_cancelled',
      'tour_past',
      'already_requested',
      'cannot_join_own',
      'cannot_thank_self',
      'journal_disabled',
      'tour_not_started',
      'not_a_participant',
      'not_pending',
      'email_not_verified',
      'photo_rejected',
      'upload_not_found',
      'upload_failed',
      'file_too_large',
      'unsupported_media_type',
      'network_error',
      'forbidden',
    ];
    if (known.includes(error.code)) return error.code;
  }
  return 'generic';
}
