/**
 * One list from two sources: the activities saved on the device (`activities_local`, with their
 * send queue state) and the ones on the server. Pure functions, no I/O.
 */
import type { ActivityStatus } from '@/db/schema';

import type { ActivitySummary } from './api';

export type SyncState = 'pending' | 'synced' | 'error';

/** Why an item is in the error state; the screen turns it into a text. */
export type ErrorKind = 'send' | 'edit' | 'delete' | 'missing';

export interface LocalStats {
  distanceM: number | null;
  movingTimeS: number | null;
  ascentM: number | null;
  descentM: number | null;
  maxEleM: number | null;
}

export interface QueueOp {
  id: number;
  status: 'pending' | 'error';
  attempts: number;
  lastError: string | null;
}

export interface LocalActivity {
  clientId: string;
  serverId: string | null;
  type: string;
  name: string | null;
  startedAt: number;
  finishedAt: number | null;
  status: ActivityStatus;
  visibility: string;
  stats: LocalStats | null;
  error: string | null;
  /** The `POST` of this activity in the send queue, if it is still there. */
  post: QueueOp | null;
}

export interface ServerOp extends QueueOp {
  kind: 'activity_delete' | 'activity_patch';
  serverId: string;
  /** The new name of a queued rename. */
  name: string | null;
}

export interface Coverage {
  /** The first page of the server list has arrived. */
  loaded: boolean;
  /** `started_at` (ms) of the oldest server item loaded; `null` when none. */
  oldest: number | null;
  /** There is no further page to load. */
  complete: boolean;
}

export interface HistoryItem {
  /** Stable key for lists and for the detail route. */
  key: string;
  clientId: string | null;
  serverId: string | null;
  name: string;
  type: string;
  startedAt: number;
  distanceM: number | null;
  movingTimeS: number | null;
  elapsedTimeS: number | null;
  ascentM: number | null;
  descentM: number | null;
  maxEleM: number | null;
  visibility: string;
  state: SyncState;
  errorKind: ErrorKind | null;
  errorMessage: string | null;
  /** The queued operation that "Retry" puts back in line, when there is one. */
  retryOpId: number | null;
}

/** Same start (within a second) and same type: how a local activity is recognised on the server. */
const MATCH_WINDOW_MS = 1000;

export function matches(local: LocalActivity, item: ActivitySummary): boolean {
  if (local.serverId !== null) return local.serverId === item.id;
  if (item.client_id) return item.client_id === local.clientId;
  return (
    local.type === item.type &&
    Math.abs(local.startedAt - new Date(item.started_at).getTime()) < MATCH_WINDOW_MS
  );
}

export function coverageOf(
  items: readonly ActivitySummary[],
  loaded: boolean,
  complete: boolean,
): Coverage {
  let oldest: number | null = null;
  for (const item of items) {
    const time = new Date(item.started_at).getTime();
    if (Number.isFinite(time) && (oldest === null || time < oldest)) oldest = time;
  }
  return { loaded, oldest, complete };
}

function localState(
  local: LocalActivity,
  matched: boolean,
  coverage: Coverage,
): Pick<HistoryItem, 'state' | 'errorKind' | 'errorMessage' | 'retryOpId'> {
  if (local.post?.status === 'error') {
    return { state: 'error', errorKind: 'send', errorMessage: local.post.lastError, retryOpId: local.post.id };
  }
  if (local.post) {
    return { state: 'pending', errorKind: null, errorMessage: null, retryOpId: null };
  }
  if (local.status === 'error') {
    return { state: 'error', errorKind: 'send', errorMessage: local.error, retryOpId: null };
  }
  if (matched || local.status === 'synced' || local.serverId !== null) {
    return { state: 'synced', errorKind: null, errorMessage: null, retryOpId: null };
  }
  // Not in the queue any more and not on the server although the list covers its date: it was
  // dropped from the queue without arriving. Never shown as sent.
  const covered = coverage.loaded && (coverage.complete || (coverage.oldest !== null && local.startedAt >= coverage.oldest));
  if (covered) {
    return { state: 'error', errorKind: 'missing', errorMessage: null, retryOpId: null };
  }
  return { state: 'synced', errorKind: null, errorMessage: null, retryOpId: null };
}

export function unify(input: {
  local: readonly LocalActivity[];
  server: readonly ActivitySummary[];
  ops: readonly ServerOp[];
  coverage: Coverage;
}): HistoryItem[] {
  const { local, server, ops, coverage } = input;
  const taken = new Set<string>();
  const items: HistoryItem[] = [];

  for (const activity of local) {
    if (activity.status === 'recording' || activity.status === 'paused' || activity.status === 'finished') {
      continue;
    }
    const match = server.find((item) => !taken.has(item.id) && matches(activity, item)) ?? null;
    if (match) taken.add(match.id);
    const state = localState(activity, match !== null, coverage);
    const stats = activity.stats;
    items.push({
      key: activity.clientId,
      clientId: activity.clientId,
      serverId: match?.id ?? activity.serverId,
      name: activity.name ?? '',
      type: activity.type,
      startedAt: activity.startedAt,
      distanceM: match?.distance_m ?? stats?.distanceM ?? null,
      movingTimeS: match?.moving_time_s ?? stats?.movingTimeS ?? null,
      elapsedTimeS:
        match?.elapsed_time_s ??
        (activity.finishedAt === null ? null : Math.round((activity.finishedAt - activity.startedAt) / 1000)),
      ascentM: match?.ascent_m ?? stats?.ascentM ?? null,
      descentM: match?.descent_m ?? stats?.descentM ?? null,
      maxEleM: match?.max_ele_m ?? stats?.maxEleM ?? null,
      visibility: match?.visibility ?? activity.visibility,
      ...state,
    });
  }

  for (const item of server) {
    if (taken.has(item.id)) continue;
    items.push({
      key: item.id,
      clientId: item.client_id ?? null,
      serverId: item.id,
      name: item.name,
      type: item.type,
      startedAt: new Date(item.started_at).getTime(),
      distanceM: item.distance_m,
      movingTimeS: item.moving_time_s,
      elapsedTimeS: item.elapsed_time_s,
      ascentM: item.ascent_m,
      descentM: item.descent_m,
      maxEleM: item.max_ele_m,
      visibility: item.visibility,
      state: 'synced',
      errorKind: null,
      errorMessage: null,
      retryOpId: null,
    });
  }

  return applyServerOps(items, ops).sort((a, b) => b.startedAt - a.startedAt);
}

/** Queued renames and deletes show at once; a failed one shows as an error, never as done. */
function applyServerOps(items: HistoryItem[], ops: readonly ServerOp[]): HistoryItem[] {
  const out: HistoryItem[] = [];
  for (const item of items) {
    const mine = ops.filter((op) => item.serverId !== null && op.serverId === item.serverId);
    const del = mine.find((op) => op.kind === 'activity_delete');
    if (del) {
      if (del.status === 'pending') continue;
      out.push({
        ...item,
        state: 'error',
        errorKind: 'delete',
        errorMessage: del.lastError,
        retryOpId: del.id,
      });
      continue;
    }
    const patch = [...mine].reverse().find((op) => op.kind === 'activity_patch');
    if (!patch) {
      out.push(item);
      continue;
    }
    const renamed = patch.name !== null ? { name: patch.name } : {};
    out.push(
      patch.status === 'error'
        ? { ...item, ...renamed, state: 'error', errorKind: 'edit', errorMessage: patch.lastError, retryOpId: patch.id }
        : item.state === 'error'
          ? { ...item, ...renamed }
          : { ...item, ...renamed, state: 'pending' },
    );
  }
  return out;
}
