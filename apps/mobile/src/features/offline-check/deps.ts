import NetInfo from '@react-native-community/netinfo';
import * as Location from 'expo-location';

/** The phone services the check reads; replaced in tests. */
export interface ReadinessDeps {
  /** Battery level from 0 to 1; `null` when the phone does not tell. */
  readBattery(): Promise<number | null>;
  /** Whether location in the background is allowed; `null` when it cannot be read. */
  readBackgroundPermission(): Promise<boolean | null>;
  /** Whether the phone is on Wi-Fi; `null` when unknown. */
  readIsWifi(): Promise<boolean | null>;
}

export const defaultDeps: ReadinessDeps = {
  // `expo-battery` is not a dependency of the app yet, so the level is unknown (shown as such).
  // Adding the package is the only change needed here.
  async readBattery() {
    return null;
  },
  async readBackgroundPermission() {
    try {
      const result = await Location.getBackgroundPermissionsAsync();
      return result.granted;
    } catch {
      return null;
    }
  },
  async readIsWifi() {
    try {
      const state = await NetInfo.fetch();
      if (state.isConnected === false) return null;
      return state.type === 'wifi';
    } catch {
      return null;
    }
  },
};
