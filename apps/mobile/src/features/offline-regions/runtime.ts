import NetInfo from '@react-native-community/netinfo';
import type { MapLocale } from '@montaro/map-style';
import { Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';

import { resolveMapStyle } from '@/features/map';
import { isOffline } from '@/lib/network';

import { mapLibreGateway } from './packs';
import type { Network, ServiceDeps } from './service';
import { getDatabase, type Region } from './store';

const listeners = new Set<() => void>();

/** Subscribes to changes in the regions table; returns the unsubscribe function. */
export function subscribeChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emitChanged(): void {
  for (const listener of listeners) listener();
}

export async function currentNetwork(): Promise<Network> {
  const state = await NetInfo.fetch();
  return { online: !isOffline(state), wifi: state.type === 'wifi' || state.type === 'ethernet' };
}

export function toNetwork(state: Awaited<ReturnType<typeof NetInfo.fetch>>): Network {
  return { online: !isOffline(state), wifi: state.type === 'wifi' || state.type === 'ethernet' };
}

function freeBytes(): number | null {
  try {
    const free = Paths.availableDiskSpace;
    return typeof free === 'number' && Number.isFinite(free) ? free : null;
  } catch {
    return null;
  }
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface NotificationTexts {
  title: string;
  body(name: string): string;
}

/** The services with the real database, MapLibre and device APIs. */
export function createServiceDeps(locale: MapLocale, texts: NotificationTexts): ServiceDeps {
  return {
    db: getDatabase(),
    gateway: mapLibreGateway,
    async resolveStyle() {
      const resolved = await resolveMapStyle({ theme: 'light', locale });
      return {
        styleUri: resolved.styleUri,
        dataVersion: resolved.config.data_version,
        maxBounds: resolved.config.max_bounds,
      };
    },
    freeBytes,
    now: () => Date.now(),
    newId,
    async notifyFinished(region: Region) {
      const permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) return;
      await Notifications.scheduleNotificationAsync({
        content: { title: texts.title, body: texts.body(region.name) },
        trigger: null,
      });
    },
    changed: emitChanged,
  };
}
