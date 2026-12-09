/** The one signal collector of the app, created on first use. */
import NetInfo from '@react-native-community/netinfo';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';

import { isOffline } from '@/lib/network';

import { locationService } from '../location';
import { signalApi } from './api';
import { SignalCollector, type SignalSnapshot } from './collector';
import { createSqliteSignalStore } from './store';

let instance: SignalCollector | null = null;

export function getSignalCollector(): SignalCollector {
  if (instance) return instance;
  const isAndroid = Platform.OS === 'android';
  const collector = new SignalCollector({
    api: signalApi,
    // iOS never opens the database: nothing is stored there.
    store: isAndroid ? createSqliteSignalStore() : inertStore,
    location: locationService,
    getNetwork: () => NetInfo.fetch(),
    now: () => Date.now(),
    isAndroid,
  });
  if (isAndroid) {
    // Samples saved while offline are sent as soon as the connection returns.
    NetInfo.addEventListener((state) => {
      if (!isOffline(state)) collector.retry();
    });
  }
  instance = collector;
  return collector;
}

const inertStore = {
  isEnabled: () => false,
  setEnabled: () => undefined,
  isDisableUnsent: () => false,
  setDisableUnsent: () => undefined,
  add: () => undefined,
  take: () => [],
  remove: () => undefined,
  count: () => 0,
  clear: () => undefined,
};

export function useSignalCollector(): { collector: SignalCollector; snapshot: SignalSnapshot } {
  const collector = getSignalCollector();
  const snapshot = useSyncExternalStore(collector.subscribe, collector.getSnapshot);
  return { collector, snapshot };
}
