import { eq } from 'drizzle-orm';

import { outbox as outboxTable } from '@/db';
import { Outbox } from '@/sync/outbox';
import { Processor } from '@/sync/processor';

import { getDatabase } from './offline';

export const SAVED_TRAIL_KIND = 'saved-trail';

export type SaveOutcome = 'done' | 'queued' | 'unauthorized' | 'failed';

let queue: { outbox: Outbox; processor: Processor } | null = null;

function getQueue(): { outbox: Outbox; processor: Processor } {
  if (!queue) {
    const outbox = new Outbox(getDatabase());
    queue = { outbox, processor: new Processor(outbox) };
  }
  return queue;
}

/**
 * Saves or unsaves a trail through the send queue (so it also works without a connection) and
 * reports what really happened: sent, still queued, needs sign-in, or failed. A later save/unsave
 * of the same trail replaces one that has not started yet.
 */
export async function setTrailSaved(trailId: string, saved: boolean): Promise<SaveOutcome> {
  const { outbox, processor } = getQueue();
  const dedupeKey = `${SAVED_TRAIL_KIND}:${trailId}`;
  outbox.enqueue({
    kind: SAVED_TRAIL_KIND,
    method: saved ? 'PUT' : 'DELETE',
    path: `/api/v1/me/saved-trails/${encodeURIComponent(trailId)}`,
    dedupeKey,
  });
  const result = await processor.run();
  if (result.stopped === 'unauthorized') return 'unauthorized';
  const row = getDatabase()
    .select({ status: outboxTable.status })
    .from(outboxTable)
    .where(eq(outboxTable.dedupeKey, dedupeKey))
    .get();
  if (!row) return 'done';
  return row.status === 'error' ? 'failed' : 'queued';
}
