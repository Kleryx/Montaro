import { z } from 'zod';

import { API_URL, ApiError, readCookie } from '@/lib/api';

const lineStringSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(z.array(z.number())),
});

const trackSchema = z.object({
  name: z.string().nullable(),
  geometry: lineStringSchema,
  points: z.number(),
  length_m: z.number(),
});
export type GpxTrack = z.infer<typeof trackSchema>;

/** `POST /api/v1/gpx/parse` (contract in #157). */
export const parseResultSchema = z.object({
  tracks: z.array(trackSchema),
  routes: z.array(trackSchema),
  waypoints: z.array(
    z.object({
      name: z.string().nullable(),
      lon: z.number(),
      lat: z.number(),
      ele_m: z.number().nullable(),
    }),
  ),
  warnings: z.array(z.object({ code: z.string(), details: z.record(z.string(), z.unknown()) })),
});
export type ParseResult = z.infer<typeof parseResultSchema>;

const errorEnvelope = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

function csrfHeaders(): Record<string, string> {
  const csrf = readCookie('montaro_csrf');
  return csrf ? { 'X-CSRF-Token': csrf } : {};
}

async function send(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, credentials: 'include' });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (response.ok) return response;
  let payload: unknown = undefined;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    /* not JSON: the generic error below */
  }
  const envelope = errorEnvelope.safeParse(payload);
  if (envelope.success) {
    const { code, message, details } = envelope.data.error;
    throw new ApiError(code, response.status, message, details ?? {});
  }
  // A proxy can refuse a large upload before the API answers.
  if (response.status === 413) throw new ApiError('file_too_large', 413, 'File too large.');
  throw new ApiError('http_error', response.status, `Request failed (${response.status}).`);
}

/** Sends the file to the server, which reads it: the browser never parses the GPX. */
export async function parseGpx(file: File): Promise<ParseResult> {
  const form = new FormData();
  form.append('file', file);
  const response = await send('/api/v1/gpx/parse', {
    method: 'POST',
    headers: { Accept: 'application/json', ...csrfHeaders() },
    body: form,
  });
  let payload: unknown;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    throw new ApiError('invalid_response', response.status, 'Invalid JSON.');
  }
  const parsed = parseResultSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError('invalid_response', response.status, 'Unexpected response from the API.');
  }
  return parsed.data;
}

export interface ExportRequest {
  name: string;
  geometry: { type: 'LineString'; coordinates: number[][] };
  waypoints: Array<{ lon: number; lat: number }>;
}

/** `POST /api/v1/gpx/export`: the GPX 1.1 file of the current plan. */
export async function exportGpx(request: ExportRequest): Promise<Blob> {
  const response = await send('/api/v1/gpx/export', {
    method: 'POST',
    headers: {
      Accept: 'application/gpx+xml',
      'Content-Type': 'application/json',
      ...csrfHeaders(),
    },
    body: JSON.stringify(request),
  });
  return response.blob();
}
