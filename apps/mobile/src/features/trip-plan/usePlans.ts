import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useTranslations } from 'use-intl';

import { getQueue } from '../contribute/queue';
import { fetchTripPlans, isOpen, type TripPlan } from './api';
import { syncReminders } from './reminder';

export const TRIP_PLANS_KEY = ['trip-plans'] as const;

/** An action waiting for a connection, shown on its plan until the server has it. */
export interface QueuedAction {
  action: 'check_in' | 'extend' | 'cancel';
  expectedReturnAt?: string;
}

const queued = new Map<string, QueuedAction>();
const listeners = new Set<() => void>();
let version = 0;

function emit(): void {
  version += 1;
  for (const listener of listeners) listener();
}

export function markQueued(planId: string, entry: QueuedAction): void {
  queued.set(planId, entry);
  emit();
}

export function queuedFor(planId: string): QueuedAction | undefined {
  return queued.get(planId);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders when the set of queued actions changes. */
export function useQueuedVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

/** The plan as the screen shows it: a queued extension already moves the displayed time. */
export function displayPlan(plan: TripPlan): TripPlan {
  const entry = queued.get(plan.id);
  return entry?.expectedReturnAt ? { ...plan, expected_return_at: entry.expectedReturnAt } : plan;
}

/** My plans, with the local reminders kept in step, and the queue watched so queued marks clear once sent. */
export function usePlans(enabled: boolean = true) {
  const t = useTranslations('mobile-trip-plan');
  const client = useQueryClient();
  const query = useQuery({ queryKey: TRIP_PLANS_KEY, queryFn: fetchTripPlans, enabled });
  useQueuedVersion();

  useEffect(() => {
    if (!enabled) return undefined;
    const { outbox } = getQueue();
    return outbox.subscribe(() => {
      if (outbox.status().pending === 0 && queued.size > 0) {
        queued.clear();
        emit();
        void client.invalidateQueries({ queryKey: TRIP_PLANS_KEY });
      }
    });
  }, [client, enabled]);

  const title = t('reminder.title');
  const body = t('reminder.body');
  const data = query.data;
  useEffect(() => {
    if (!data) return;
    // A reminder that cannot be scheduled is not an error the user can act on; the plan itself is unchanged.
    syncReminders(data, { title, body }).catch(() => undefined);
  }, [data, title, body]);

  const refresh = useCallback(() => client.invalidateQueries({ queryKey: TRIP_PLANS_KEY }), [client]);
  const open = (data ?? []).filter(isOpen);
  return { query, plans: open, refresh };
}
