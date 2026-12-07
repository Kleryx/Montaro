import { and, eq, inArray, isNotNull, lt } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import { activitiesLocal, activityPoints } from './schema';

export const RAW_POINTS_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes the raw GPS points of activities that were synced more than 30 days ago (counted from
 * the finish time). Activities that are not synced, or have no finish time, keep their points,
 * and the activity rows themselves are never deleted. Returns the number of activities cleaned.
 */
export function cleanup<TRun, TSchema extends Record<string, unknown>>(
  db: BaseSQLiteDatabase<'sync', TRun, TSchema>,
  now: number = Date.now(),
): number {
  const cutoff = now - RAW_POINTS_RETENTION_DAYS * DAY_MS;
  const old = db
    .select({ clientId: activitiesLocal.clientId })
    .from(activitiesLocal)
    .where(
      and(
        eq(activitiesLocal.status, 'synced'),
        isNotNull(activitiesLocal.finishedAt),
        lt(activitiesLocal.finishedAt, cutoff),
      ),
    )
    .all();
  if (old.length === 0) return 0;
  const ids = old.map((row) => row.clientId);
  db.delete(activityPoints).where(inArray(activityPoints.clientId, ids)).run();
  return ids.length;
}
