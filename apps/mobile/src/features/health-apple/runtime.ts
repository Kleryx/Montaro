import { useSyncExternalStore } from 'react';

import { healthKitPort } from './healthkit';
import { AppleHealthService } from './service';
import { asyncSettingStore } from './settingStore';
import type { SaveResult } from './types';

let instance: AppleHealthService | null = null;

/** The one Apple Health service of the app, created on first use. */
export function getAppleHealth(): AppleHealthService {
  instance ??= new AppleHealthService(healthKitPort, asyncSettingStore);
  return instance;
}

/** The outcome of the last write (a failure is shown to the user). */
export function useAppleHealthResult(): SaveResult | null {
  const service = getAppleHealth();
  return useSyncExternalStore(service.subscribe, service.getLastResult);
}
