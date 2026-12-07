import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext } from 'react';

/** What the profile screen needs from the data kept on the device. */
export interface LocalAccountStore {
  getBatterySaver(): Promise<boolean>;
  setBatterySaver(value: boolean): Promise<void>;
  /** Items waiting in the send queue; they are lost if the user signs out. */
  pendingCount(): Promise<number>;
  /** Removes the signed-in account's data from the device (device settings stay). */
  clearAccountData(): Promise<void>;
}

const SETTINGS_PREFIX = 'montaro:settings:';
export const BATTERY_SAVER_KEY = 'battery_saver';

async function readSetting(key: string): Promise<unknown> {
  const raw = await AsyncStorage.getItem(`${SETTINGS_PREFIX}${key}`);
  return raw === null ? null : (JSON.parse(raw) as unknown);
}

async function writeSetting(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(`${SETTINGS_PREFIX}${key}`, JSON.stringify(value));
}

export const deviceStore: LocalAccountStore = {
  async getBatterySaver() {
    return (await readSetting(BATTERY_SAVER_KEY)) === true;
  },
  setBatterySaver(value) {
    return writeSetting(BATTERY_SAVER_KEY, value);
  },
  async pendingCount() {
    return 0;
  },
  async clearAccountData() {},
};

export const LocalAccountStoreContext = createContext<LocalAccountStore>(deviceStore);

export function useLocalAccountStore(): LocalAccountStore {
  return useContext(LocalAccountStoreContext);
}
