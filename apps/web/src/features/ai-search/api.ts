import { z } from 'zod';

import { API_URL, ApiError, apiFetch, readCookie } from '@/lib/api';

import { trailSummarySchema } from '../explore/api';

export const MIN_QUERY = 3;
export const MAX_QUERY = 300;

/** The filters the API returns: the parameters of `GET /api/v1/trails`, plus the resolved area. */
export const aiFiltersSchema = z.object({
  activity: z.string().optional(),
  length_min: z.number().nullable().optional(),
  length_max: z.number().nullable().optional(),
  ascent_min: z.number().nullable().optional(),
  ascent_max: z.number().nullable().optional(),
  duration_max: z.number().nullable().optional(),
  effort: z.array(z.number()).nullable().optional(),
  sac_max: z.string().nullable().optional(),
  marking_shape: z.array(z.string()).nullable().optional(),
  marking_color: z.array(z.string()).nullable().optional(),
  loop: z.boolean().nullable().optional(),
  has_hut: z.boolean().nullable().optional(),
  has_water: z.boolean().nullable().optional(),
  sort: z.string().nullable().optional(),
  area_name: z.string().nullable().optional(),
  area_id: z.string().nullable().optional(),
});
export type AiFilters = z.infer<typeof aiFiltersSchema>;

/** The caller's AI searches today; `null` limit and remaining mean "no limit". */
export const quotaSchema = z.object({
  limit: z.number().nullable(),
  remaining: z.number().nullable(),
  resets_in_s: z.number(),
});
export type Quota = z.infer<typeof quotaSchema>;

export const aiSearchResponseSchema = z.object({
  filters: aiFiltersSchema,
  chips: z.array(z.object({ field: z.string(), value: z.unknown() })),
  unsupported: z.array(z.string()),
  results: z.object({
    items: z.array(trailSummarySchema),
    next_cursor: z.string().nullable(),
  }),
  provider: z.string(),
  model: z.string(),
  /** Set when the answer comes from the regular search instead of the AI, and why. */
  fallback: z.enum(['budget_exhausted', 'provider_unavailable']).nullable().optional(),
  cached: z.boolean().optional(),
  quota: quotaSchema.nullable().optional(),
});
export type AiSearchResponse = z.infer<typeof aiSearchResponseSchema>;

export function fetchAiSearch(
  query: string,
  locale: 'ro' | 'en',
  turnstileToken?: string | null,
): Promise<AiSearchResponse> {
  return apiFetch('/api/v1/ai-search', {
    method: 'POST',
    body: { query, locale, ...(turnstileToken ? { turnstile_token: turnstileToken } : {}) },
    schema: aiSearchResponseSchema,
  });
}

/** The steps the API really takes, in this order; some are skipped for a question. */
export const AI_STEPS = ['understand', 'area', 'filter', 'sort'] as const;
export type AiStepId = (typeof AI_STEPS)[number];

export const aiStepEventSchema = z.object({
  type: z.literal('step'),
  step: z.enum(AI_STEPS),
  status: z.enum(['running', 'done', 'error']),
  /** The area asked for (`area`), as written while running and as resolved once done. */
  name: z.string().optional(),
  found: z.boolean().optional(),
  /** Trails of the first page (`filter`). */
  count: z.number().optional(),
  has_more: z.boolean().optional(),
  sort: z.string().optional(),
  cached: z.boolean().optional(),
  code: z.string().optional(),
  message: z.string().optional(),
});
export type AiStepEvent = z.infer<typeof aiStepEventSchema>;

const aiStreamEventSchema = z.discriminatedUnion('type', [
  aiStepEventSchema,
  z.object({ type: z.literal('result'), response: aiSearchResponseSchema }),
  z.object({
    type: z.literal('error'),
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  }),
]);

const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

/**
 * Asks `POST /api/v1/ai-search/stream` and reports each step as the API finishes it. Resolves with
 * the same response as `fetchAiSearch`. Every failure is an `ApiError`: a refusal before the
 * stream (limit, bot check, missing key), or an `error` line of the stream.
 */
export async function streamAiSearch(
  query: string,
  locale: 'ro' | 'en',
  options: {
    turnstileToken?: string | null;
    onStep: (event: AiStepEvent) => void;
    signal?: AbortSignal;
  },
): Promise<AiSearchResponse> {
  const headers: Record<string, string> = {
    Accept: 'application/x-ndjson',
    'Content-Type': 'application/json',
  };
  const csrf = readCookie('montaro_csrf');
  if (csrf) headers['X-CSRF-Token'] = csrf;
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1/ai-search/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query,
        locale,
        ...(options.turnstileToken ? { turnstile_token: options.turnstileToken } : {}),
      }),
      credentials: 'include',
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('network_error', 0, 'Network request failed.');
  }

  if (!response.ok) {
    let payload: unknown = undefined;
    try {
      payload = JSON.parse(await response.text()) as unknown;
    } catch {
      // Not JSON: the generic error below.
    }
    const envelope = errorEnvelopeSchema.safeParse(payload);
    if (envelope.success) {
      const { code, message, details } = envelope.data.error;
      throw new ApiError(code, response.status, message, details ?? {});
    }
    throw new ApiError('http_error', response.status, `Request failed (${response.status}).`);
  }

  let final: AiSearchResponse | null = null;
  const handle = (line: string) => {
    if (!line.trim()) return;
    let raw: unknown;
    try {
      raw = JSON.parse(line) as unknown;
    } catch {
      throw new ApiError('invalid_response', response.status, 'Invalid JSON.');
    }
    const parsed = aiStreamEventSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError('invalid_response', response.status, 'Unexpected response from the API.');
    }
    const event = parsed.data;
    if (event.type === 'step') options.onStep(event);
    else if (event.type === 'result') final = event.response;
    else {
      throw new ApiError(
        event.error.code,
        response.status,
        event.error.message,
        event.error.details ?? {},
      );
    }
  };

  try {
    const reader = response.body?.getReader();
    if (!reader) {
      (await response.text()).split('\n').forEach(handle);
    } else {
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(handle);
        if (done) break;
      }
      handle(buffer);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (final === null) {
    throw new ApiError('invalid_response', response.status, 'The answer ended without a result.');
  }
  return final;
}

export const aiQuotaResponseSchema = z.object({
  signed_in: z.boolean(),
  plan: z.string(),
  quota: quotaSchema,
  turnstile_configured: z.boolean(),
  turnstile_site_key: z.string().nullable(),
});
export type AiQuotaResponse = z.infer<typeof aiQuotaResponseSchema>;

export const aiQuotaKey = ['ai-search', 'quota'] as const;

export function fetchAiQuota(signal?: AbortSignal): Promise<AiQuotaResponse> {
  return apiFetch('/api/v1/ai-search/quota', { schema: aiQuotaResponseSchema, signal });
}
