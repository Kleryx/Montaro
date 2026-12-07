import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

import type { Outbox, OutboxStatus } from './outbox';
import type { Processor } from './processor';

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
