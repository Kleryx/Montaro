import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** How long an emergency share stays open unless it is stopped: 4 hours. */
export const EMERGENCY_SHARE_MINUTES = 240;
/** The API accepts one batch of positions every 4 s per share; we send every 5 s. */
export const SEND_EVERY_MS = 5_000;

const createdSchema = z.object({
  id: z.string(),
  token: z.string(),
  share_url: z.string(),
  expires_at: z.string(),
});
export type LiveShare = z.infer<typeof createdSchema>;

const stoppedSchema = z.object({ id: z.string(), status: z.string() });

const linkSchema = z.object({ code: z.string(), url: z.string() });
export type LiveLink = z.infer<typeof linkSchema>;
export const liveLinkKey = ['live-link'] as const;

/** The person's fixed tracking link (#1289): the same for every share until a new one is made. */
export function fetchLiveLink(signal?: AbortSignal): Promise<LiveLink> {
  return apiFetch('/api/v1/live-link', { schema: linkSchema, signal });
}

/** A new fixed link; the old one stops working at once. */
export function regenerateLiveLink(): Promise<LiveLink> {
  return apiFetch('/api/v1/live-link/regenerate', { method: 'POST', schema: linkSchema });
}

export interface LivePosition {
  lat: number;
  lon: number;
  accuracy: number;
  at: Date;
}

/** Opens a live share for the signed-in user (`401` when nobody is signed in). */
export function startLiveShare(label: string): Promise<LiveShare> {
  return apiFetch('/api/v1/live-shares', {
    method: 'POST',
    body: { duration_minutes: EMERGENCY_SHARE_MINUTES, label: label.slice(0, 60) },
    schema: createdSchema,
  });
}

export function sendLivePositions(shareId: string, positions: LivePosition[]): Promise<unknown> {
  return apiFetch(`/api/v1/live-shares/${encodeURIComponent(shareId)}/positions`, {
    method: 'POST',
    body: {
      positions: positions.slice(-100).map((p) => ({
        lat: p.lat,
        lon: p.lon,
        accuracy_m: Math.min(Math.max(p.accuracy, 0), 100_000),
        recorded_at: p.at.toISOString(),
      })),
    },
    schema: z.unknown(),
  });
}

export function stopLiveShare(shareId: string): Promise<unknown> {
  return apiFetch(`/api/v1/live-shares/${encodeURIComponent(shareId)}/stop`, {
    method: 'POST',
    schema: stoppedSchema,
  });
}

/** Links that open a message with the text already filled in; the person still presses send. */
export function smsLink(text: string): string {
  return `sms:?&body=${encodeURIComponent(text)}`;
}

export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
