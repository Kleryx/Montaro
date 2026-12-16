import { apiFetch } from '@/lib/api';

import {
  type BanDays,
  type DecisionAction,
  decisionResultSchema,
  type QueueFilters,
  queuePageSchema,
} from './schemas';

export const queueKey = (filters: QueueFilters) =>
  ['admin', 'moderation', 'queue', filters] as const;

export function listQueue(filters: QueueFilters, cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ status: filters.status });
  if (filters.type) params.set('type', filters.type);
  if (cursor) params.set('cursor', cursor);
  return apiFetch(`/api/v1/admin/moderation/queue?${params.toString()}`, {
    schema: queuePageSchema,
    signal,
  });
}

export interface Decision {
  action: DecisionAction;
  note: string;
  /** `null` leaves the author alone; `0` is the explicit "no suspension" choice. */
  banUserDays: BanDays | null;
}

export function decide(itemId: string, decision: Decision) {
  const note = decision.note.trim();
  return apiFetch(`/api/v1/admin/moderation/items/${encodeURIComponent(itemId)}/decision`, {
    method: 'POST',
    body: {
      action: decision.action,
      note,
      ban_user_days: decision.action === 'approve' || decision.action === 'warn' ? null : decision.banUserDays,
    },
    schema: decisionResultSchema,
  });
}
