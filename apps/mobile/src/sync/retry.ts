/** Retry policy of the send queue: when a failed operation is tried again. */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Delay after the 1st, 2nd, 3rd, 4th failure; every later failure waits the last value (6 h). */
const LONGEST_DELAY_MS = 6 * HOUR;
export const RETRY_DELAYS_MS = [
  30 * SECOND,
  2 * MINUTE,
  10 * MINUTE,
  HOUR,
  LONGEST_DELAY_MS,
] as const;

/** After this many failed attempts the operation stops retrying and becomes an error. */
export const MAX_ATTEMPTS = 20;

/** The wait before the next try, given how many attempts have already failed (1-based). */
export function retryDelay(failedAttempts: number): number {
  const index = Math.min(Math.max(failedAttempts, 1), RETRY_DELAYS_MS.length) - 1;
  return RETRY_DELAYS_MS[index] ?? LONGEST_DELAY_MS;
}

/**
 * Reads a `Retry-After` header (seconds or an HTTP date) as a delay in milliseconds.
 * Returns `null` when the header is missing or unreadable.
 */
export function parseRetryAfter(value: string | null, now: number): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * SECOND;
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  return Math.max(0, date - now);
}

export type Outcome =
  | { type: 'sent' }
  /** No HTTP answer at all (offline, DNS): try again at the next trigger, not counted. */
  | { type: 'offline' }
  | { type: 'retry'; delayMs: number | null; message: string }
  | { type: 'error'; message: string }
  | { type: 'unauthorized'; message: string };

/**
 * Decides what to do with an HTTP status:
 * 2xx sent; 401 stops the queue; 408 and 5xx retry; 429 retries after `Retry-After`;
 * every other 4xx is an error at once, with the API message.
 */
export function classify(status: number, message: string, retryAfterMs: number | null): Outcome {
  if (status >= 200 && status < 300) return { type: 'sent' };
  if (status === 401) return { type: 'unauthorized', message };
  if (status === 429) return { type: 'retry', delayMs: retryAfterMs, message };
  if (status === 408) return { type: 'retry', delayMs: null, message };
  if (status >= 400 && status < 500) return { type: 'error', message };
  return { type: 'retry', delayMs: null, message };
}
