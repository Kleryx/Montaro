/** Reads the activities of the device and its send queue, and changes them (rename, delete, retry). */
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import * as schema from '@/db/schema';
import { ACTIVITY_KIND, type Outbox, type SyncDatabase } from '@/sync/outbox';
import type { Processor } from '@/sync/processor';

import { buildActivityBody } from '../recording/payload';
import { RecordingStore } from '../recording/store';
import type { TrackPoint } from '../recording/stats';
import type { ActivityType, Visibility } from '../recording/types';
import { ACTIVITIES_PATH } from './api';
import type { HistoryItem, LocalActivity, LocalStats, QueueOp, ServerOp } from './unify';

const { activitiesLocal, outbox: outboxTable } = schema;

export const PATCH_KIND = 'activity_patch';
export const DELETE_KIND = 'activity_delete';
export const MAX_NAME_LENGTH = 120;

export type ActionErrorCode = 'invalid_name' | 'not_synced_yet' | 'sending' | 'save_failed';

export class ActionError extends Error {
  readonly code: ActionErrorCode;
  constructor(code: ActionErrorCode) {
    super(code);
    this.name = 'ActionError';
    this.code = code;
  }
}

export interface Snapshot {
  local: LocalActivity[];
  ops: ServerOp[];
}

const CLIENT_ID = /"client_id":"([0-9a-fA-F-]+)"/;

function parseStats(json: string | null): LocalStats | null {
  if (json === null) return null;
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    const num = (value: unknown): number | null =>
      typeof value === 'number' && Number.isFinite(value) ? value : null;
    return {
      distanceM: num(raw.distance_m),
      movingTimeS: num(raw.moving_time_s),
      ascentM: num(raw.ascent_m),
      descentM: num(raw.descent_m),
      maxEleM: num(raw.max_ele_m),
    };
  } catch {
    return null;
  }
}

function serverIdOf(path: string): string | null {
  if (!path.startsWith(`${ACTIVITIES_PATH}/`)) return null;
  const id = path.slice(ACTIVITIES_PATH.length + 1);
  return id === '' || id.includes('/') ? null : decodeURIComponent(id);
}

/** Points are thinned for the map: the full track stays on the device for the upload. */
export function thinPoints(points: readonly TrackPoint[], max: number): TrackPoint[] {
  if (points.length <= max) return [...points];
  const out: TrackPoint[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i += 1) out.push(points[Math.round(i * step)]!);
  return out;
}

export class ActivitiesService {
  private readonly store: RecordingStore;

  constructor(
    private readonly db: SyncDatabase,
    private readonly outbox: Outbox,
    private readonly processor: Processor,
  ) {
    this.store = new RecordingStore(db);
  }

  snapshot(): Snapshot {
    const rows = this.db
      .select()
      .from(activitiesLocal)
      .where(inArray(activitiesLocal.status, ['queued', 'synced', 'error']))
      .all();
    // Only the start of the body is read: it holds `client_id`, and a track can be very large.
    const queue = this.db
      .select({
        id: outboxTable.id,
        kind: outboxTable.kind,
        path: outboxTable.path,
        status: outboxTable.status,
        attempts: outboxTable.attempts,
        lastError: outboxTable.lastError,
        head: sql<string | null>`substr(${outboxTable.bodyJson}, 1, 600)`,
      })
      .from(outboxTable)
      .orderBy(asc(outboxTable.id))
      .all();

    const posts = new Map<string, QueueOp>();
    const ops: ServerOp[] = [];
    for (const row of queue) {
      const base: QueueOp = {
        id: row.id,
        status: row.status,
        attempts: row.attempts,
        lastError: row.lastError,
      };
      if (row.kind === ACTIVITY_KIND) {
        const clientId = row.head === null ? null : CLIENT_ID.exec(row.head)?.[1];
        if (clientId) posts.set(clientId, base);
      } else if (row.kind === DELETE_KIND || row.kind === PATCH_KIND) {
        const serverId = serverIdOf(row.path);
        if (serverId === null) continue;
        let name: string | null = null;
        if (row.kind === PATCH_KIND && row.head !== null) {
          try {
            const body = JSON.parse(row.head) as { name?: unknown };
            if (typeof body.name === 'string') name = body.name;
          } catch {
            name = null;
          }
        }
        ops.push({ ...base, kind: row.kind, serverId, name });
      }
    }

    const local = rows.map(
      (row): LocalActivity => ({
        clientId: row.clientId,
        serverId: row.serverId,
        type: row.type,
        name: row.name,
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
        status: row.status,
        visibility: row.visibility,
        stats: parseStats(row.statsJson),
        error: row.error,
        post: posts.get(row.clientId) ?? null,
      }),
    );
    return { local, ops };
  }

  /** The track kept on the device for this activity (simplified for the map). */
  localTrack(clientId: string): TrackPoint[] {
    return thinPoints(this.store.points(clientId), 600);
  }

  /** Sends what waits in the queue (does nothing offline). */
  flush(): void {
    void this.processor.run().catch(() => undefined);
  }

  private postRows(clientId: string): { id: number; attempts: number }[] {
    return this.db
      .select({
        id: outboxTable.id,
        attempts: outboxTable.attempts,
        head: sql<string | null>`substr(${outboxTable.bodyJson}, 1, 120)`,
      })
      .from(outboxTable)
      .where(eq(outboxTable.kind, ACTIVITY_KIND))
      .all()
      .filter((row) => row.head !== null && CLIENT_ID.exec(row.head)?.[1] === clientId);
  }

  /** „Reîncearcă trimiterea”: the failed item goes back to "pending". */
  retry(item: HistoryItem): void {
    if (item.retryOpId !== null) {
      this.outbox.retry(item.retryOpId);
      this.flush();
      return;
    }
    // Lost from the queue (or failed on the device): queue it again from the points on the device.
    if (item.clientId === null) return;
    const row = this.db
      .select()
      .from(activitiesLocal)
      .where(eq(activitiesLocal.clientId, item.clientId))
      .get();
    if (!row) return;
    this.enqueuePost(row.clientId, {
      type: row.type as ActivityType,
      name: row.name ?? item.name,
      startedAt: row.startedAt,
      visibility: row.visibility as Visibility,
    });
    this.db
      .update(activitiesLocal)
      .set({ status: 'queued', error: null })
      .where(eq(activitiesLocal.clientId, row.clientId))
      .run();
    this.flush();
  }

  private enqueuePost(
    clientId: string,
    input: { type: ActivityType; name: string; startedAt: number; visibility: Visibility },
  ): void {
    const body = buildActivityBody({
      clientId,
      type: input.type,
      name: input.name,
      startedAt: input.startedAt,
      points: this.store.points(clientId),
      visibility: input.visibility,
    });
    this.outbox.enqueue({
      kind: ACTIVITY_KIND,
      method: 'POST',
      path: ACTIVITIES_PATH,
      body,
      dedupeKey: `activity:${clientId}`,
    });
  }

  rename(item: HistoryItem, rawName: string): void {
    const name = rawName.trim();
    if (name.length < 1 || name.length > MAX_NAME_LENGTH) throw new ActionError('invalid_name');

    if (item.clientId !== null) {
      const row = this.db
        .select()
        .from(activitiesLocal)
        .where(eq(activitiesLocal.clientId, item.clientId))
        .get();
      if (row) {
        const waiting = this.postRows(row.clientId);
        if (waiting.some((post) => post.attempts > 0 && item.state === 'pending')) {
          throw new ActionError('sending');
        }
        this.db.update(activitiesLocal).set({ name }).where(eq(activitiesLocal.clientId, row.clientId)).run();
        if (waiting.length > 0) {
          // Not on the server yet: the queued upload carries the new name.
          for (const post of waiting) this.db.delete(outboxTable).where(eq(outboxTable.id, post.id)).run();
          this.enqueuePost(row.clientId, {
            type: row.type as ActivityType,
            name,
            startedAt: row.startedAt,
            visibility: row.visibility as Visibility,
          });
          this.flush();
          return;
        }
      }
    }
    if (item.serverId === null) throw new ActionError('not_synced_yet');
    this.outbox.enqueue({
      kind: PATCH_KIND,
      method: 'PATCH',
      path: `${ACTIVITIES_PATH}/${item.serverId}`,
      body: { name },
      dedupeKey: `${PATCH_KIND}:${item.serverId}`,
    });
    this.flush();
  }

  /** Local copy gone at once; on the server through the send queue, so it also works offline. */
  remove(item: HistoryItem): void {
    if (item.state === 'error' && item.errorKind === 'delete') return;
    const waiting = item.clientId === null ? [] : this.postRows(item.clientId);
    if (waiting.some((post) => post.attempts > 0 && item.state === 'pending')) {
      throw new ActionError('sending');
    }
    if (item.serverId === null && item.clientId !== null && waiting.length === 0 && item.state === 'synced') {
      throw new ActionError('not_synced_yet');
    }
    // Delete in the queue first: if it fails nothing is lost on the device.
    if (item.serverId !== null) {
      this.outbox.enqueue({
        kind: DELETE_KIND,
        method: 'DELETE',
        path: `${ACTIVITIES_PATH}/${item.serverId}`,
        dedupeKey: `${DELETE_KIND}:${item.serverId}`,
      });
    }
    if (item.clientId !== null) {
      const clientId = item.clientId;
      this.db.transaction((tx) => {
        for (const post of waiting) tx.delete(outboxTable).where(eq(outboxTable.id, post.id)).run();
        tx.delete(schema.activityPoints).where(eq(schema.activityPoints.clientId, clientId)).run();
        tx.delete(activitiesLocal).where(and(eq(activitiesLocal.clientId, clientId))).run();
      });
    }
    this.flush();
  }
}
