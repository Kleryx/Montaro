/** The one service of the screens, created on first use with the app database and the send queue. */
import { openAppDatabase } from '@/db/client';
import { Outbox, type SyncDatabase } from '@/sync/outbox';
import { Processor } from '@/sync/processor';

import { ActivitiesService } from './service';

let instance: ActivitiesService | null = null;

export function getActivitiesService(): ActivitiesService {
  if (instance) return instance;
  const db = openAppDatabase() as unknown as SyncDatabase;
  const outbox = new Outbox(db);
  instance = new ActivitiesService(db, outbox, new Processor(outbox));
  return instance;
}
