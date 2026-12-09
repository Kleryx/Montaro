/** The battery level every 5 minutes (`expo-battery`), kept for the last 30 minutes. */
import * as Battery from 'expo-battery';
import { useEffect, useState } from 'react';

import { SAMPLE_INTERVAL_MS, WINDOW_MS, type BatterySample } from './predictBattery';

export interface BatteryReading {
  samples: readonly BatterySample[];
  /** The phone is charging or full: the drain is not estimated. */
  charging: boolean;
  /** The level could not be read. */
  failed: boolean;
}

export function useBatteryLevel(): BatteryReading {
  const [reading, setReading] = useState<BatteryReading>({ samples: [], charging: false, failed: false });

  useEffect(() => {
    let cancelled = false;
    const read = async (): Promise<void> => {
      try {
        const [level, state] = await Promise.all([
          Battery.getBatteryLevelAsync(),
          Battery.getBatteryStateAsync(),
        ]);
        if (cancelled) return;
        const charging = state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
        if (level < 0) {
          // -1: the system does not give the level.
          setReading((previous) => ({ ...previous, failed: true }));
          return;
        }
        const now = Date.now();
        setReading((previous) => ({
          // A charging phone breaks the drain series: it starts again after unplugging.
          samples: charging
            ? [{ at: now, level: level * 100 }]
            : [...previous.samples, { at: now, level: level * 100 }].filter((s) => s.at >= now - WINDOW_MS),
          charging,
          failed: false,
        }));
      } catch {
        if (!cancelled) setReading((previous) => ({ ...previous, failed: true }));
      }
    };
    void read();
    const timer = setInterval(() => void read(), SAMPLE_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return reading;
}
