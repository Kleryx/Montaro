import { useSyncExternalStore } from 'react';

import { AppleHealthService, type SaveResult } from '../health-apple';
import { healthConnectPort } from './healthconnect';
import { healthConnectSettingStore } from './settingStore';

let instance: AppleHealthService | null = null;

/**
 * The one Health Connect service of the app, created on first use. It is the same write-only
 * service as for Apple Health (nothing is written while the option is off), with the Android port.
 */
export function getHealthConnect(): AppleHealthService {
  instance ??= new AppleHealthService(healthConnectPort, healthConnectSettingStore);
  return instance;
}

/** The outcome of the last write (a failure is shown to the user). */
export function useHealthConnectResult(): SaveResult | null {
  const service = getHealthConnect();
  return useSyncExternalStore(service.subscribe, service.getLastResult);
}
