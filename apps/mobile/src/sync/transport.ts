/** Sends one queued operation to the Montaro API. */
import { API_URL, getToken } from '@/lib/api';

import type { OutboxOperation } from './outbox';

/** The part of a `fetch` response the processor reads. */
export interface SendResponse {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

/** Resolves with the HTTP answer; rejects when there is no answer at all (offline). */
export type Send = (op: OutboxOperation) => Promise<SendResponse>;

export const sendWithFetch: Send = async (op) => {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Client': 'mobile' };
  if (op.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${API_URL}${op.path}`, {
    method: op.method,
    headers,
    body: op.body === undefined ? undefined : JSON.stringify(op.body),
  });
};

/** The API message from an error envelope, or a generic one with the status. */
export function errorMessage(status: number, text: string): string {
  try {
    const payload = JSON.parse(text) as { error?: { message?: unknown } };
    const message = payload.error?.message;
    if (typeof message === 'string' && message !== '') return message;
  } catch {
    // Not JSON: fall through to the generic message.
  }
  return `Request failed (${status}).`;
}
