/** Taking a roll call: it is saved on the device first and leaves through the send queue. */
import { eq } from 'drizzle-orm';

import { openAppDatabase } from '@/db/client';
import { outbox as outboxTable } from '@/db/schema';
import { Outbox, type SyncDatabase } from '@/sync/outbox';
import { Processor } from '@/sync/processor';

import { GROUPS_PATH } from './api';
import type { Member, RollCallRecord } from './schemas';
import { saveCall } from './store';

export const ROLL_CALL_KIND = 'roll-call';

export type Mark = 'present' | 'absent';
export type SubmitOutcome = 'sent' | 'queued' | 'unauthorized' | 'failed';

export interface QueueLike {
  outbox: Pick<Outbox, 'enqueue'>;
  processor: Pick<Processor, 'run'>;
  /** Whether an operation with this dedupe key is still waiting (`error` when it gave up). */
  statusOf(dedupeKey: string): 'pending' | 'error' | null;
}

let queue: QueueLike | null = null;

function defaultQueue(): QueueLike {
  if (queue) return queue;
  const db = openAppDatabase() as unknown as SyncDatabase;
  const outbox = new Outbox(db);
  queue = {
    outbox,
    processor: new Processor(outbox),
    statusOf: (key) => {
      const row = db
        .select({ status: outboxTable.status })
        .from(outboxTable)
        .where(eq(outboxTable.dedupeKey, key))
        .get();
      return row ? row.status : null;
    },
  };
  return queue;
}

/** Everyone must be marked before the roll call can be saved: nobody is guessed present or absent. */
export function splitMarks(
  members: readonly Member[],
  marks: Readonly<Record<string, Mark | undefined>>,
): { present: string[]; absent: string[]; unmarked: number } {
  const present: string[] = [];
  const absent: string[] = [];
  let unmarked = 0;
  for (const member of members) {
    const mark = marks[member.user_id];
    if (mark === 'present') present.push(member.user_id);
    else if (mark === 'absent') absent.push(member.user_id);
    else unmarked += 1;
  }
  return { present, absent, unmarked };
}

export interface SubmitInput {
  groupId: string;
  checkpointId: string;
  presentUserIds: string[];
  absentUserIds: string[];
  takenAt?: Date;
}

/**
 * Saves the roll call on the device (it stays available offline), queues it and tries to send it
 * now. A later roll call at the same checkpoint replaces one that has not started leaving yet.
 */
export async function submitRollCall(
  input: SubmitInput,
  q: QueueLike = defaultQueue(),
): Promise<{ record: RollCallRecord; outcome: SubmitOutcome }> {
  const takenAt = (input.takenAt ?? new Date()).toISOString();
  const record: RollCallRecord = {
    checkpointId: input.checkpointId,
    takenAt,
    presentUserIds: input.presentUserIds,
    absentUserIds: input.absentUserIds,
  };
  await saveCall(input.groupId, record);
  const dedupeKey = `${ROLL_CALL_KIND}:${input.groupId}:${input.checkpointId}`;
  q.outbox.enqueue({
    kind: ROLL_CALL_KIND,
    method: 'POST',
    path: `${GROUPS_PATH}/${encodeURIComponent(input.groupId)}/roll-calls`,
    body: {
      checkpoint_id: input.checkpointId,
      taken_at: takenAt,
      present_user_ids: input.presentUserIds,
      absent_user_ids: input.absentUserIds,
    },
    dedupeKey,
  });
  const result = await q.processor.run();
  if (result.stopped === 'unauthorized') return { record, outcome: 'unauthorized' };
  const status = q.statusOf(dedupeKey);
  if (status === null) return { record, outcome: 'sent' };
  return { record, outcome: status === 'error' ? 'failed' : 'queued' };
}
