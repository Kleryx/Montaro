/** The result of one check. `unknown` is shown as such; it is never turned into a pass. */
export type CheckState = 'ok' | 'missing' | 'warning' | 'unknown' | 'checking';

export type CheckId = 'route' | 'packs' | 'landmarks' | 'background' | 'battery';

export interface CheckResult {
  id: CheckId;
  state: CheckState;
  /** Detail key under `checks.<id>`, e.g. `ok`, `missing`, `downloading`. */
  detail: string;
  /** Battery level in whole percent, when known. */
  percent?: number;
}

/** What is kept on the phone for the trail or plan that is about to start. */
export interface OfflineSnapshot {
  /** `none` when nothing is saved for this trail or plan. */
  status: 'none' | 'queued' | 'downloading' | 'ready' | 'error';
  packCount: number;
  landmarkCount: number;
}

export interface ReadinessInput {
  offline: OfflineSnapshot;
  /** `null` while the answer is not in yet. */
  background: boolean | null | 'pending';
  /** Battery level from 0 to 1; `null` when the phone does not tell; `'pending'` while reading. */
  battery: number | null | 'pending';
}

export const BATTERY_WARN_BELOW = 0.5;

export function evaluateChecks(input: ReadinessInput): CheckResult[] {
  const { offline } = input;
  const results: CheckResult[] = [];

  const routeReady = offline.status === 'ready';
  results.push({
    id: 'route',
    state: routeReady ? 'ok' : 'missing',
    detail: routeReady
      ? 'ok'
      : offline.status === 'downloading' || offline.status === 'queued'
        ? 'downloading'
        : offline.status === 'error'
          ? 'error'
          : 'missing',
  });

  // The map packs are complete only when the saved item is `ready` and it lists packs.
  const packsComplete = routeReady && offline.packCount > 0;
  results.push({
    id: 'packs',
    state: packsComplete ? 'ok' : 'missing',
    detail: packsComplete ? 'ok' : 'missing',
  });

  const landmarksCached = offline.landmarkCount > 0;
  results.push({
    id: 'landmarks',
    state: landmarksCached ? 'ok' : 'missing',
    detail: landmarksCached ? 'ok' : 'missing',
  });

  if (input.background === 'pending') {
    results.push({ id: 'background', state: 'checking', detail: 'unknown' });
  } else if (input.background === null) {
    results.push({ id: 'background', state: 'unknown', detail: 'unknown' });
  } else {
    results.push({
      id: 'background',
      state: input.background ? 'ok' : 'missing',
      detail: input.background ? 'ok' : 'missing',
    });
  }

  if (input.battery === 'pending') {
    results.push({ id: 'battery', state: 'checking', detail: 'unknown' });
  } else if (input.battery === null) {
    results.push({ id: 'battery', state: 'unknown', detail: 'unknown' });
  } else {
    const percent = Math.round(Math.min(1, Math.max(0, input.battery)) * 100);
    const low = input.battery < BATTERY_WARN_BELOW;
    results.push({
      id: 'battery',
      state: low ? 'warning' : 'ok',
      detail: low ? 'warning' : 'ok',
      percent,
    });
  }
  return results;
}

/** Checks that can be fixed by downloading. */
export function needsDownload(results: readonly CheckResult[]): boolean {
  return results.some(
    (result) =>
      (result.id === 'route' || result.id === 'packs' || result.id === 'landmarks') &&
      result.state === 'missing',
  );
}

/** True while an answer is still being read. */
export function isChecking(results: readonly CheckResult[]): boolean {
  return results.some((result) => result.state === 'checking');
}

/**
 * Everything is in order: nothing missing, nothing still being read, no battery warning.
 * An unknown value (for example a phone that does not report the battery) does not hold the
 * check open, but it stays visible as "unknown".
 */
export function allClear(results: readonly CheckResult[]): boolean {
  return results.every((result) => result.state === 'ok' || result.state === 'unknown');
}
