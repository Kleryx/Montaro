import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

const TAG = 'montaro-navigation';

/** Keeps the screen on while `active`. A failure is reported, never hidden. */
export function useKeepScreenOn(active: boolean, onError: () => void): void {
  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    activateKeepAwakeAsync(TAG).catch(() => {
      if (!cancelled) onError();
    });
    return () => {
      cancelled = true;
      void deactivateKeepAwake(TAG);
    };
    // `onError` is a stable setter call from the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
