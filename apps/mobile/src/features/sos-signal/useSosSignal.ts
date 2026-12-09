import * as Brightness from 'expo-brightness';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { sosSchedule } from './sosSchedule';

export type SosError = 'brightness' | 'torch' | null;

/**
 * Plays the SOS schedule. `lit` is the current on/off state (drives the torch and the screen).
 * Maximum screen brightness is set when the signal starts and the previous value is restored on stop.
 */
export function useSosSignal(): {
  active: boolean;
  lit: boolean;
  reducedMotion: boolean;
  error: SosError;
  start(): void;
  stop(): void;
} {
  const [active, setActive] = useState(false);
  const [lit, setLit] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [error, setError] = useState<SosError>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousBrightness = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => alive && setReducedMotion(value))
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  const restoreBrightness = useCallback(async () => {
    const previous = previousBrightness.current;
    previousBrightness.current = null;
    if (previous === null) return;
    try {
      await Brightness.setBrightnessAsync(previous);
    } catch {
      setError('brightness');
    }
  }, []);

  const stop = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setActive(false);
    setLit(false);
    void restoreBrightness();
  }, [restoreBrightness]);

  const start = useCallback(() => {
    setError(null);
    setActive(true);
    void (async () => {
      try {
        previousBrightness.current = await Brightness.getBrightnessAsync();
        await Brightness.setBrightnessAsync(1);
      } catch {
        previousBrightness.current = null;
        setError('brightness');
      }
    })();
    const steps = sosSchedule();
    let index = 0;
    const run = (): void => {
      const step = steps[index % steps.length];
      index += 1;
      setLit(step.on);
      timer.current = setTimeout(run, step.ms);
    };
    run();
  }, []);

  // Stops the timer and restores brightness if the screen closes while the signal runs.
  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
    void restoreBrightness();
  }, [restoreBrightness]);

  return { active, lit, reducedMotion, error, start, stop };
}
