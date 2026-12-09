import AsyncStorage from '@react-native-async-storage/async-storage';

import type { HealthSettingStore } from '../health-apple';

export const HEALTH_CONNECT_KEY = 'montaro:settings:health_connect.enabled';

/** Off until the user turns it on; anything unreadable counts as off. */
export const healthConnectSettingStore: HealthSettingStore = {
  async isEnabled() {
    try {
      return (await AsyncStorage.getItem(HEALTH_CONNECT_KEY)) === 'true';
    } catch {
      return false;
    }
  },
  async setEnabled(value) {
    await AsyncStorage.setItem(HEALTH_CONNECT_KEY, value ? 'true' : 'false');
  },
};
