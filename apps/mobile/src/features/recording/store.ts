/** Local persistence of a recording (`activities_local` and `activity_points`): every point is written as it arrives. */
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

import * as schema from '@/db/schema';
import type { ActivityStatus } from '@/db/schema';
import type { SyncDatabase } from '@/sync/outbox';

import type { TrackPoint } from './stats';
import type { ActivityType, Visibility } from './types';

const { activitiesLocal, activityPoints, settings } = schema;

export interface StoredActivity {
  clientId: string;
  type: ActivityType;
  name: string | null;
  startedAt: number;
  finishedAt: number | null;
  status: ActivityStatus;
  visibility: Visibility;
}

export class RecordingStore {
  constructor(private readonly db: SyncDatabase) {}

  create(input: { clientId: string; type: ActivityType; startedAt: number }): void {
    this.db
      .insert(activitiesLocal)
      .values({
        clientId: input.clientId,
        type: input.type,
        startedAt: input.startedAt,
        status: 'recording',
        visibility: 'private',
      })
      .run();
  }

  appendPoint(clientId: string, seq: number, point: TrackPoint): void {
    this.db
      .insert(activityPoints)
      .values({
        clientId,
        seq,
        lon: point.lon,
        lat: point.lat,
        ele: point.ele,
        t: point.t,
        accuracy: point.accuracy,
      })
      .run();
  }

  setStatus(clientId: string, status: ActivityStatus, finishedAt?: number): void {
    this.db
      .update(activitiesLocal)
      .set(finishedAt === undefined ? { status } : { status, finishedAt })
      .where(eq(activitiesLocal.clientId, clientId))
      .run();
  }

  /** The recording that was not saved or discarded (killed app, restart), newest first. */
  findUnfinished(): StoredActivity | null {
    const row = this.db
      .select()
      .from(activitiesLocal)
      .where(inArray(activitiesLocal.status, ['recording', 'paused', 'finished']))
      .orderBy(desc(activitiesLocal.startedAt))
      .get();
    if (!row) return null;
    return {
      clientId: row.clientId,
      type: row.type as ActivityType,
      name: row.name,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      status: row.status,
      visibility: row.visibility as Visibility,
    };
  }

  points(clientId: string): TrackPoint[] {
    return this.db
      .select()
      .from(activityPoints)
      .where(eq(activityPoints.clientId, clientId))
      .orderBy(asc(activityPoints.seq))
      .all()
      .map((row) => ({
        lon: row.lon,
        lat: row.lat,
        ele: row.ele,
        t: row.t,
        accuracy: row.accuracy,
        speed: null,
      }));
  }

  /** The next free `seq` for the points of this activity. */
  nextSeq(clientId: string): number {
    const row = this.db
      .select({ max: sql<number | null>`max(${activityPoints.seq})` })
      .from(activityPoints)
      .where(eq(activityPoints.clientId, clientId))
      .get();
    return row?.max === null || row?.max === undefined ? 0 : row.max + 1;
  }

  /** Saved on the device and waiting in the send queue. */
  markQueued(
    clientId: string,
    input: {
      name: string;
      type: ActivityType;
      visibility: Visibility;
      finishedAt: number;
      statsJson: string;
    },
  ): void {
    this.db
      .update(activitiesLocal)
      .set({
        name: input.name,
        type: input.type,
        visibility: input.visibility,
        finishedAt: input.finishedAt,
        statsJson: input.statsJson,
        status: 'queued',
      })
      .where(eq(activitiesLocal.clientId, clientId))
      .run();
  }

  delete(clientId: string): void {
    this.db.transaction((tx) => {
      tx.delete(activityPoints).where(eq(activityPoints.clientId, clientId)).run();
      tx.delete(activitiesLocal).where(and(eq(activitiesLocal.clientId, clientId))).run();
    });
  }

  getSetting<T>(key: string, fallback: T): T {
    const row = this.db.select().from(settings).where(eq(settings.key, key)).get();
    if (!row) return fallback;
    try {
      return JSON.parse(row.valueJson) as T;
    } catch {
      return fallback;
    }
  }

  setSetting(key: string, value: unknown): void {
    const valueJson = JSON.stringify(value);
    this.db
      .insert(settings)
      .values({ key, valueJson })
      .onConflictDoUpdate({ target: settings.key, set: { valueJson } })
      .run();
  }
}
