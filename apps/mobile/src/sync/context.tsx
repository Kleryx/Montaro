import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';

import { openAppDatabase } from '@/db/client';

import { Outbox, type OutboxStatus, type SyncDatabase } from './outbox';
import { Processor } from './processor';
import { startSync } from './triggers';

export interface SyncValue {
  outbox: Outbox;
  processor: Processor;
}

const SyncContext = createContext<SyncValue | null>(null);

export function SyncProvider({
  value,
  children,
}: {
  value: SyncValue;
  children: ReactNode;
}): ReactNode {
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

let appSync: SyncValue | null = null;

/** The one queue and processor of the app, created on first use over the app database. */
function getAppSync(): SyncValue {
  if (appSync) return appSync;
  const outbox = new Outbox(openAppDatabase() as unknown as SyncDatabase);
  appSync = { outbox, processor: new Processor(outbox) };
  return appSync;
}

/**
 * Mounted once at the root: provides the queue to the screens and starts the processor
 * (connection back, app in the foreground, retry timer). The triggers stop on unmount.
 */
export function AppSync({ children }: { children: ReactNode }): ReactNode {
  const value = getAppSync();
  useEffect(() => startSync(value.processor), [value]);
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncValue {
  const value = useContext(SyncContext);
  if (!value) throw new Error('useSync needs a SyncProvider');
  return value;
}

/** `{pending, errors}` of the send queue, updated on every change. */
export function useOutboxStatus(): OutboxStatus {
  const { outbox } = useSync();
  return useSyncExternalStore(
    (listener) => outbox.subscribe(listener),
    () => outbox.status(),
  );
}
