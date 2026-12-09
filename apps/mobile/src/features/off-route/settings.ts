import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_THRESHOLD_M, THRESHOLDS_M, type ThresholdM } from './evaluateOffRoute';

const KEY = 'montaro:off-route';

export interface OffRoutePrefs {
  enabled: boolean;
  thresholdM: ThresholdM;
}

export const DEFAULT_OFF_ROUTE_PREFS: OffRoutePrefs = { enabled: true, thresholdM: DEFAULT_THRESHOLD_M };

/** Settings kept on the phone; they work without a connection. */
export async function loadOffRoutePrefs(): Promise<OffRoutePrefs> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_OFF_ROUTE_PREFS;
    const data = JSON.parse(raw) as { enabled?: unknown; thresholdM?: unknown };
    const threshold = THRESHOLDS_M.find((value) => value === data.thresholdM);
    return {
      enabled: data.enabled !== false,
      thresholdM: threshold ?? DEFAULT_THRESHOLD_M,
    };
  } catch {
    return DEFAULT_OFF_ROUTE_PREFS;
  }
}

export async function saveOffRoutePrefs(prefs: OffRoutePrefs): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(prefs));
}
