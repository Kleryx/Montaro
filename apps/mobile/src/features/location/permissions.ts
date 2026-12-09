import * as Location from 'expo-location';
import { Linking } from 'react-native';

export type PermissionOutcome =
  | { status: 'granted' }
  | { status: 'denied'; step: 'foreground' | 'background'; canAskAgain: boolean };

/**
 * First "while using the app", then "in the background" (so the track keeps going with the
 * screen locked). The caller explains why before calling this. A refusal at either step is
 * reported, never hidden.
 */
export async function requestRecordingPermissions(): Promise<PermissionOutcome> {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) {
    return { status: 'denied', step: 'foreground', canAskAgain: foreground.canAskAgain };
  }
  const background = await Location.requestBackgroundPermissionsAsync();
  if (!background.granted) {
    return { status: 'denied', step: 'background', canAskAgain: background.canAskAgain };
  }
  return { status: 'granted' };
}

/** Link to the system settings of the app, where the user can allow the location again. */
export function openLocationSettings(): Promise<void> {
  return Linking.openSettings();
}
