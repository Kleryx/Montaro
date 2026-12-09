import { useEffect, useState } from 'react';
import { useSyncExternalStore } from 'react';

import { getRecorder } from './runtime';
import type { Recorder, RecorderSnapshot } from './recorder';

/** The recorder and its current state; the screen re-renders on every change. */
export function useRecorder(): { recorder: Recorder; snapshot: RecorderSnapshot } {
  const recorder = getRecorder();
  const snapshot = useSyncExternalStore(recorder.subscribe, recorder.getSnapshot);
  return { recorder, snapshot };
}

/** The current time, refreshed every second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
