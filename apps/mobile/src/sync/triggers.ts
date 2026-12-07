/** When the queue runs: connection back, app in the foreground, background task. */
import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';

import { isOffline } from '@/lib/network';

import type { Processor } from './processor';

export const BACKGROUND_TASK_NAME = 'montaro-outbox-sync';
/** The shortest interval the OS is asked for; it may run the task less often. */
export const BACKGROUND_INTERVAL_MINUTES = 15;

/** Starts the foreground triggers; returns a function that stops them. */
export function startSync(processor: Processor): () => void {
  let wasOffline: boolean | null = null;
  const stopNet = NetInfo.addEventListener((state) => {
    const offline = isOffline(state);
    if (!offline && wasOffline !== false) void processor.run();
    wasOffline = offline;
  });

  let lastAppState: string | null | undefined = AppState.currentState;
  const appSub = AppState.addEventListener('change', (next) => {
    if (next === 'active' && lastAppState !== 'active') void processor.run();
    processor.enableWakeTimer(next === 'active');
    lastAppState = next;
  });

  processor.enableWakeTimer(true);
  void processor.run();

  return () => {
    stopNet();
    appSub.remove();
    processor.enableWakeTimer(false);
  };
}

/** The part of `expo-task-manager` used to define the background task. */
export interface TaskManagerLike {
  defineTask(name: string, task: () => Promise<unknown>): void;
}

/** The part of `expo-background-task` used to register it. */
export interface BackgroundTaskLike {
  registerTaskAsync(name: string, options: { minimumInterval: number }): Promise<void>;
  BackgroundTaskResult: { Success: number; Failed: number };
}

/**
 * Defines and registers the periodic background run. The modules are passed in so this file
 * does not depend on `expo-background-task` until it is added to the app.
 */
export async function registerBackgroundSync(
  getProcessor: () => Processor,
  taskManager: TaskManagerLike,
  backgroundTask: BackgroundTaskLike,
): Promise<void> {
  taskManager.defineTask(BACKGROUND_TASK_NAME, async () => {
    try {
      await getProcessor().run();
      return backgroundTask.BackgroundTaskResult.Success;
    } catch {
      return backgroundTask.BackgroundTaskResult.Failed;
    }
  });
  await backgroundTask.registerTaskAsync(BACKGROUND_TASK_NAME, {
    minimumInterval: BACKGROUND_INTERVAL_MINUTES,
  });
}
