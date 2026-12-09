/** Battery saver state: the `battery_saver` device setting, shared by the screens that react to it. */
import { useSyncExternalStore } from 'react';

import { deviceStore } from '../profile/localStore';

type Listener = () => void;

let active = false;
let loaded = false;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    void deviceStore.getBatterySaver().then(
      (value) => {
        active = value;
        emit();
      },
      () => {
        loaded = false;
      },
    );
  }
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the battery saver is on. */
export function useBatterySaver(): boolean {
  return useSyncExternalStore(subscribe, () => active);
}

/** Saves the setting, then updates the listeners; a failed save is thrown and the state stays as it was. */
export async function setBatterySaverActive(value: boolean): Promise<void> {
  await deviceStore.setBatterySaver(value);
  active = value;
  loaded = true;
  emit();
}

/** Camera moves are instant while the saver is on. */
export function cameraAnimationMs(saver: boolean, normalMs: number): number {
  return saver ? 0 : normalMs;
}
