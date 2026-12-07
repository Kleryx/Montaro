import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { PushPlatform } from './client';

/** Android channels: alerts on saved trails are urgent, everything else is general. */
export const ANDROID_CHANNELS = {
  alerts: 'alerts',
  general: 'general',
} as const;

/** The EAS project the Expo push token belongs to; `null` when the build has none. */
export function pushProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const fromExtra = extra?.eas?.projectId;
  if (typeof fromExtra === 'string' && fromExtra) return fromExtra;
  const fromEas = Constants.easConfig?.projectId;
  return typeof fromEas === 'string' && fromEas ? fromEas : null;
}

/** Push works only in the iOS and Android apps. */
export function pushPlatform(): PushPlatform | null {
  return Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null;
}
