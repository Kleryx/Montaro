import AsyncStorage from '@react-native-async-storage/async-storage';

import type { HealthSettingStore } from './types';

export const APPLE_HEALTH_KEY = 'montaro:settings:health_apple.enabled';

/** Off until the user turns it on; anything unreadable counts as off. */
export const asyncSettingStore: HealthSettingStore = {
  async isEnabled() {
    try {
      return (await AsyncStorage.getItem(APPLE_HEALTH_KEY)) === 'true';
    } catch {
      return false;
    }
  },
  async setEnabled(value) {
    await AsyncStorage.setItem(APPLE_HEALTH_KEY, value ? 'true' : 'false');
  },
};
