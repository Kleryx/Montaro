import { Outbox } from '@/sync/outbox';
import { Processor } from '@/sync/processor';
import { getDatabase } from '@/features/trail/offline';

let queue: { outbox: Outbox; processor: Processor } | null = null;

/** The send queue of the app (#117), created on first use like the one of saved trails. */
export function getQueue(): { outbox: Outbox; processor: Processor } {
  if (!queue) {
    const outbox = new Outbox(getDatabase());
    queue = { outbox, processor: new Processor(outbox) };
  }
  return queue;
}
