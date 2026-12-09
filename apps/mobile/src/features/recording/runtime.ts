/** The one recorder of the app, created on first use with the app database and the send queue. */
import { openAppDatabase } from '@/db/client';
import { Outbox, ACTIVITY_KIND, type SyncDatabase } from '@/sync/outbox';

import { locationService, requestRecordingPermissions } from '../location';
import { Recorder } from './recorder';
import { RecordingStore } from './store';

let instance: Recorder | null = null;

export const ACTIVITIES_PATH = '/api/v1/activities';

export function getRecorder(): Recorder {
  if (instance) return instance;
  const db = openAppDatabase() as unknown as SyncDatabase;
  const outbox = new Outbox(db);
  instance = new Recorder({
    store: new RecordingStore(db),
    location: locationService,
    requestPermissions: requestRecordingPermissions,
    enqueue: (body) =>
      void outbox.enqueue({
        kind: ACTIVITY_KIND,
        method: 'POST',
        path: ACTIVITIES_PATH,
        body,
        dedupeKey: `activity:${body.client_id}`,
      }),
  });
  return instance;
}

// Created when the app starts, so points that arrive while no screen is open are still saved.
void getRecorder();
