/** Battery prediction: pure functions, no I/O. Levels are percentages (0-100), times are epoch milliseconds. */

export interface BatterySample {
  /** Epoch milliseconds. */
  at: number;
  /** Battery level, 0-100. */
  level: number;
}

export interface BatteryPrediction {
  /** Latest known level (%); `null` without samples. */
  currentLevel: number | null;
  /** Drain in percentage points per hour; 0 when the level is flat or rising; `null` when it cannot be estimated. */
  drainPerHour: number | null;
  /** Estimated level (%) at arrival, rounded and kept in 0-100; `null` when unknown. */
  levelAtArrival: number | null;
  /** The estimate is under the warning threshold. */
  warn: boolean;
  /** The current level is at or under the suggestion threshold. */
  suggestSaver: boolean;
}

export const SAMPLE_INTERVAL_MS = 5 * 60_000;
export const WINDOW_MS = 30 * 60_000;
export const WARN_BELOW_PERCENT = 15;
export const SUGGEST_AT_PERCENT = 20;
/** Fewer samples, or a shorter span, make the slope too noisy to be shown. */
export const MIN_SAMPLES = 3;
export const MIN_SPAN_MS = 10 * 60_000;

/** Least-squares slope of level over time, in percentage points per hour; `null` when it is undefined. */
function slopePerHour(samples: readonly BatterySample[]): number | null {
  const n = samples.length;
  const t0 = samples[0]?.at ?? 0;
  let sumX = 0;
  let sumY = 0;
  for (const s of samples) {
    sumX += (s.at - t0) / 3_600_000;
    sumY += s.level;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let den = 0;
  for (const s of samples) {
    const dx = (s.at - t0) / 3_600_000 - meanX;
    num += dx * (s.level - meanY);
    den += dx * dx;
  }
  return den === 0 ? null : num / den;
}

/**
 * Drain rate (linear regression over the last 30 minutes before the newest sample) and the level
 * expected `etaMinutes` after it. Unknown inputs give `null`, not a guess.
 */
export function predictBattery(
  samples: readonly BatterySample[],
  etaMinutes: number | null,
): BatteryPrediction {
  const valid = samples
    .filter((s) => Number.isFinite(s.at) && Number.isFinite(s.level) && s.level >= 0 && s.level <= 100)
    .sort((a, b) => a.at - b.at);
  const latest = valid[valid.length - 1];
  if (!latest) {
    return { currentLevel: null, drainPerHour: null, levelAtArrival: null, warn: false, suggestSaver: false };
  }
  const recent = valid.filter((s) => s.at >= latest.at - WINDOW_MS);
  const span = latest.at - (recent[0]?.at ?? latest.at);
  let drainPerHour: number | null = null;
  if (recent.length >= MIN_SAMPLES && span >= MIN_SPAN_MS) {
    const slope = slopePerHour(recent);
    if (slope !== null) drainPerHour = Math.max(0, -slope);
  }
  let levelAtArrival: number | null = null;
  if (drainPerHour !== null && etaMinutes !== null && Number.isFinite(etaMinutes) && etaMinutes >= 0) {
    const projected = latest.level - (drainPerHour * etaMinutes) / 60;
    levelAtArrival = Math.min(100, Math.max(0, Math.round(projected)));
  }
  return {
    currentLevel: latest.level,
    drainPerHour,
    levelAtArrival,
    warn: levelAtArrival !== null && levelAtArrival < WARN_BELOW_PERCENT,
    suggestSaver: latest.level <= SUGGEST_AT_PERCENT,
  };
}
