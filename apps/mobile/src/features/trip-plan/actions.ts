/**
 * Check-in, extend and cancel. Online they go straight to the API; with no connection they wait
 * in the send queue and the outcome says `queued`, so the screen never claims they arrived.
 */
import { ApiError } from '@/lib/api';
import { getQueue } from '../contribute/queue';

import {
  MAX_TRIP_DAYS,
  cancelPath,
  checkInPath,
  extendPath,
  sendAction,
  type TripPlan,
} from './api';

export const CHECK_IN_KIND = 'check_in';
export const TRIP_PLAN_KIND = 'trip_plan';

export type ActionOutcome = 'sent' | 'queued';

function isOfflineError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'network_error';
}

async function run(
  path: string,
  kind: string,
  dedupeKey: string,
  body?: Record<string, unknown>,
): Promise<ActionOutcome> {
  try {
    await sendAction(path, body);
    return 'sent';
  } catch (error) {
    if (!isOfflineError(error)) throw error;
    const { outbox, processor } = getQueue();
    outbox.enqueue({ kind, method: 'POST', path, body, dedupeKey });
    void processor.run();
    return 'queued';
  }
}

export function checkIn(plan: TripPlan): Promise<ActionOutcome> {
  return run(checkInPath(plan.id), CHECK_IN_KIND, `${CHECK_IN_KIND}:${plan.id}`);
}

export function cancelPlan(plan: TripPlan): Promise<ActionOutcome> {
  return run(cancelPath(plan.id), TRIP_PLAN_KIND, `${TRIP_PLAN_KIND}:cancel:${plan.id}`);
}

/** The new return time, `hours` after the current one. */
export function extendedReturn(plan: TripPlan, hours: number): string {
  return new Date(Date.parse(plan.expected_return_at) + hours * 3_600_000).toISOString();
}

/** The server accepts a return time at most 7 days after the start. */
export function canExtend(plan: TripPlan, hours: number): boolean {
  const next = Date.parse(plan.expected_return_at) + hours * 3_600_000;
  return next <= Date.parse(plan.start_at) + MAX_TRIP_DAYS * 86_400_000;
}

export function extend(plan: TripPlan, hours: number): Promise<ActionOutcome> {
  return run(
    extendPath(plan.id),
    TRIP_PLAN_KIND,
    `${TRIP_PLAN_KIND}:extend:${plan.id}`,
    { expected_return_at: extendedReturn(plan, hours) },
  );
}
