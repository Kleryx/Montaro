import { apiFetch } from '@/lib/api';

import {
  emptySchema,
  guideStatusSchema,
  type Level,
  messagePageSchema,
  messageSchema,
  pointWeatherSchema,
  type Reason,
  tourPageSchema,
  tourSchema,
} from './schemas';

export const toursKey = ['group-tours'] as const;
export const tourKey = (id: string) => ['group-tours', id] as const;
export const messagesKey = (id: string) => ['group-tours', id, 'messages'] as const;

export interface CreateTourInput {
  title: string;
  /** Exactly one of `trail_id` and `plan_id`. */
  trail_id: string | null;
  plan_id: string | null;
  start_at: string;
  meeting_point: { lon: number; lat: number; label: string };
  difficulty: string;
  required_level: Level;
  language: string;
  capacity: number;
  /** Price per person, paid to the guide; amount 0 is free. */
  cost: { amount: number; currency: 'RON' | 'EUR' };
  included: string;
  gear: string;
  description: string;
  publish: boolean;
}

const base = (id: string) => `/api/v1/group-tours/${encodeURIComponent(id)}`;

export interface TourFilters {
  dateFrom: string;
  dateTo: string;
  areaId: string;
  free: boolean;
  priceMax: string;
  seats: boolean;
  organizerId?: string;
}

export const guideStatusKey = ['group-tours', 'guide-status'] as const;

export function listTours(filters: Partial<TourFilters> = {}, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: '100' });
  if (filters.dateFrom) params.set('date_from', filters.dateFrom);
  if (filters.dateTo) params.set('date_to', filters.dateTo);
  if (filters.areaId) params.set('area_id', filters.areaId);
  if (filters.free) params.set('free', 'true');
  else if (filters.priceMax) params.set('price_max', filters.priceMax.replace(',', '.'));
  if (filters.seats) params.set('seats', 'true');
  if (filters.organizerId) params.set('organizer_id', filters.organizerId);
  return apiFetch(`/api/v1/group-tours?${params.toString()}`, { schema: tourPageSchema, signal });
}
export const getGuideStatus = (signal?: AbortSignal) =>
  apiFetch('/api/v1/group-tours/guide-status', { schema: guideStatusSchema, signal });
export const confirmRequest = (id: string, userId: string) =>
  apiFetch(`${base(id)}/requests/${encodeURIComponent(userId)}/confirm`, {
    method: 'POST',
    schema: tourSchema,
  });
export const declineRequest = (id: string, userId: string) =>
  apiFetch(`${base(id)}/requests/${encodeURIComponent(userId)}/decline`, {
    method: 'POST',
    schema: tourSchema,
  });
export const listMyTours = (signal?: AbortSignal) =>
  apiFetch('/api/v1/group-tours/mine', { schema: tourPageSchema, signal });
export const getTour = (id: string, signal?: AbortSignal) =>
  apiFetch(base(id), { schema: tourSchema, signal });
export const createTour = (body: CreateTourInput) =>
  apiFetch('/api/v1/group-tours', { method: 'POST', body, schema: tourSchema });
export const publishTour = (id: string) =>
  apiFetch(`${base(id)}/publish`, { method: 'POST', schema: tourSchema });
export const unpublishTour = (id: string) =>
  apiFetch(`${base(id)}/unpublish`, { method: 'POST', schema: tourSchema });
export const cancelTour = (id: string) =>
  apiFetch(`${base(id)}/cancel`, { method: 'POST', schema: tourSchema });
export const joinTour = (id: string, level: Level) =>
  apiFetch(`${base(id)}/join`, { method: 'POST', body: { level }, schema: tourSchema });
export const leaveTour = (id: string) =>
  apiFetch(`${base(id)}/join`, { method: 'DELETE', schema: tourSchema });
export const listMessages = (id: string, signal?: AbortSignal) =>
  apiFetch(`${base(id)}/messages?limit=50`, { schema: messagePageSchema, signal });
export const sendMessage = (id: string, text: string) =>
  apiFetch(`${base(id)}/messages`, { method: 'POST', body: { text }, schema: messageSchema });
export const reportTour = (id: string, reason: Reason) =>
  apiFetch(`${base(id)}/reports`, { method: 'POST', body: { reason }, schema: emptySchema });
export const reportMessage = (id: string, messageId: string, reason: Reason) =>
  apiFetch(`${base(id)}/messages/${encodeURIComponent(messageId)}/reports`, {
    method: 'POST',
    body: { reason },
    schema: emptySchema,
  });
export const pointWeather = (lat: number, lon: number, signal?: AbortSignal) =>
  apiFetch(`/api/v1/weather/point?lat=${lat}&lon=${lon}`, { schema: pointWeatherSchema, signal });
