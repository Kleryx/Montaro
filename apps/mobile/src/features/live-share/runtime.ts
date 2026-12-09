/** The one live-share manager of the app, created on first use. */
import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { isOffline } from '@/lib/network';
import { deviceStore } from '../profile/localStore';

import { locationService, requestRecordingPermissions } from '../location';
import { liveShareApi } from './api';
import { LiveShareManager, type LiveShareSnapshot } from './manager';
import { createSqliteQueue } from './queue';

let instance: LiveShareManager | null = null;

export function getLiveShare(): LiveShareManager {
  if (instance) return instance;
  const manager = new LiveShareManager({
    api: liveShareApi,
    queue: createSqliteQueue(),
    location: locationService,
    requestPermissions: requestRecordingPermissions,
    getBatterySaver: () => deviceStore.getBatterySaver(),
    now: () => Date.now(),
  });
  // Positions saved while offline are sent as soon as the connection returns.
  NetInfo.addEventListener((state) => {
    if (!isOffline(state)) manager.retry();
  });
  instance = manager;
  return manager;
}

export function useLiveShare(): { manager: LiveShareManager; snapshot: LiveShareSnapshot } {
  const manager = getLiveShare();
  const snapshot = useSyncExternalStore(manager.subscribe, manager.getSnapshot);
  return { manager, snapshot };
}

/** The current time, refreshed every 30 s while `active`. */
export function useMinuteClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
