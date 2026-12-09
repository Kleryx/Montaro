import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useState } from 'react';

import { isOffline } from '@/lib/network';

import { flushTasks, listTasks, subscribeTasks, type PhotoTask } from './photos';

/**
 * The contributions with photos that wait on the phone. Whenever the phone gets a connection (and
 * when it is opened) the queue is tried again.
 */
export function usePendingTasks(): PhotoTask[] {
  const [tasks, setTasks] = useState<PhotoTask[]>([]);
  const refresh = useCallback(() => {
    void listTasks().then(setTasks, () => setTasks([]));
  }, []);

  useEffect(() => {
    refresh();
    void flushTasks().catch(() => undefined);
    const stopTasks = subscribeTasks(refresh);
    const stopNet = NetInfo.addEventListener((state) => {
      if (!isOffline(state)) void flushTasks().catch(() => undefined);
    });
    return () => {
      stopTasks();
      stopNet();
    };
  }, [refresh]);

  return tasks;
}
