import { API_URL, ApiError, apiFetch } from '@/lib/api';

import { trailPageSchema } from '../explore/api';

import {
  createdSchema,
  emptySchema,
  searchSchema,
  statusSchema,
  tripPlanListSchema,
} from './schemas';

export const tripPlansKey = ['trip-plans'] as const;

export interface CreateInput {
  plan_id: string | null;
  trail_id: string | null;
  start_at: string;
  expected_return_at: string;
  contact: { name: string; email: string };
  notes: string;
}

export const listTripPlans = (signal?: AbortSignal) =>
  apiFetch('/api/v1/trip-plans', { schema: tripPlanListSchema, signal });

export const createTripPlan = (body: CreateInput) =>
  apiFetch('/api/v1/trip-plans', { method: 'POST', body, schema: createdSchema });

export const checkIn = (id: string) =>
  apiFetch(`/api/v1/trip-plans/${id}/check-in`, { method: 'POST', schema: statusSchema });

export const extend = (id: string, expectedReturnAt: string) =>
  apiFetch(`/api/v1/trip-plans/${id}/extend`, {
    method: 'POST',
    body: { expected_return_at: expectedReturnAt },
    schema: emptySchema,
  });

export const cancel = (id: string) =>
  apiFetch(`/api/v1/trip-plans/${id}/cancel`, { method: 'POST', schema: emptySchema });

export const answerContact = (answer: 'confirm' | 'decline', token: string) =>
  apiFetch(`/api/v1/public/trip-plans/${answer}`, {
    method: 'POST',
    body: { token },
    schema: emptySchema,
  });

export const searchTrails = (query: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/search?q=${encodeURIComponent(query)}&types=trail&limit=8`, {
    schema: searchSchema,
    signal,
  });

/** Downloads the iCalendar file of an active plan; failures become `ApiError`. */
export async function downloadCalendar(id: string): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/trip-plans/${id}/calendar.ics`, {
      credentials: 'include',
    });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (!response.ok) {
    let code = 'http_error';
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      /* not JSON: keep the generic error */
    }
    throw new ApiError(code, response.status, message);
  }
  return response.blob();
}

/** The first trails of a massif (`GET /api/v1/trails?area_id=`), to pick from as cards. */
export const listAreaTrails = (areaId: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/trails?area_id=${encodeURIComponent(areaId)}&limit=20`, {
    schema: trailPageSchema,
    signal,
  });
