import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import { logout } from '@/features/auth';
import { ApiError } from '@/lib/api';
import type { Locale } from '@/lib/i18n';

import { deleteDevice, registerDevice } from './client';
import { pushPlatform, pushProjectId } from './config';

export const PUSH_TOKEN_KEY = 'montaro_push_token';

/**
 * What happened to the last registration: `failed` and `not_configured` are shown in the profile
 * so a device that does not receive notifications never looks like it does.
 */
export type RegistrationStatus = 'idle' | 'registered' | 'failed' | 'not_configured';

let status: RegistrationStatus = 'idle';
const listeners = new Set<() => void>();

function setStatus(next: RegistrationStatus): void {
  status = next;
  listeners.forEach((listener) => listener());
}

export function useRegistrationStatus(): RegistrationStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}

/** For tests: forgets the last status. */
export function resetRegistrationStatus(): void {
  setStatus('idle');
}

/**
 * Registers this device for the signed-in user, but only if the user already allowed
 * notifications: it never asks for the permission itself.
 */
export async function registerPushDevice(locale: Locale): Promise<RegistrationStatus> {
  const platform = pushPlatform();
  if (!platform) return status;
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return status;
  const projectId = pushProjectId();
  if (!projectId) {
    setStatus('not_configured');
    return status;
  }
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await registerDevice(token, platform, locale);
    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token);
    setStatus('registered');
  } catch {
    setStatus('failed');
  }
  return status;
}

/**
 * Removes this device from the user's account. A device or session the API no longer knows
 * counts as removed; any other failure is thrown so the caller can show it and retry.
 */
export async function unregisterPushDevice(): Promise<void> {
  const token = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
  if (token) {
    try {
      await deleteDevice(token);
    } catch (error) {
      if (!(error instanceof ApiError && (error.status === 401 || error.status === 404))) {
        throw error;
      }
    }
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  }
  setStatus('idle');
}

/**
 * Signing out with push: the device is removed first, while the session still exists, so the
 * phone stops receiving the account's notifications. If that fails, the user stays signed in.
 */
export async function logoutWithPush(): Promise<void> {
  await unregisterPushDevice();
  await logout();
}

const OFFERED_KEY = 'montaro_push_offered';

export async function wasOffered(context: string): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(OFFERED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) && list.includes(context);
  } catch {
    return false;
  }
}

export async function markOffered(context: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(OFFERED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    const next = Array.isArray(list) ? [...new Set([...list, context])] : [context];
    await AsyncStorage.setItem(OFFERED_KEY, JSON.stringify(next));
  } catch {
    // Not remembering only means the offer may come back once more.
  }
}
