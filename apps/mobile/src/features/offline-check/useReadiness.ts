import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  countPois,
  getDatabase,
  getPlanRow,
  listTrailRows,
  parsePackNames,
  subscribeChanges,
} from '../offline-trails/store';
import { useOfflineActions } from '../offline-trails/useOfflineItems';

import { evaluateChecks, type CheckResult, type OfflineSnapshot } from './checks';
import { defaultDeps, type ReadinessDeps } from './deps';

const EMPTY: OfflineSnapshot = { status: 'none', packCount: 0, landmarkCount: 0 };

/** What is saved on the phone for the trail (by slug) or the plan (by id). */
export function readSnapshot(trail: string | null, plan: string | null): OfflineSnapshot {
  try {
    const db = getDatabase();
    if (trail !== null) {
      const row = listTrailRows(db).find((item) => item.slug === trail);
      if (!row) return EMPTY;
      return {
        status: row.offlineStatus,
        packCount: parsePackNames(row.offlinePackNamesJson).length,
        landmarkCount: countPois(db, 'trail', row.trailId),
      };
    }
    if (plan !== null) {
      const row = getPlanRow(db, plan);
      if (!row) return EMPTY;
      return {
        status: row.offlineStatus,
        packCount: parsePackNames(row.offlinePackNamesJson).length,
        landmarkCount: countPois(db, 'plan', plan),
      };
    }
  } catch {
    // An unreadable database counts as "nothing saved".
  }
  return EMPTY;
}

export interface Readiness {
  results: CheckResult[];
  /** `null` while unknown. */
  isWifi: boolean | null;
  /** Error code of the last download started from here, or `null`. */
  downloadError: string | null;
  downloading: boolean;
  download(): Promise<void>;
  /** Reads the permission again (after the person comes back from settings). */
  refresh(): void;
}

export function useReadiness(
  trail: string | null,
  plan: string | null,
  deps: ReadinessDeps = defaultDeps,
): Readiness {
  const [snapshot, setSnapshot] = useState<OfflineSnapshot>(() => readSnapshot(trail, plan));
  const [background, setBackground] = useState<boolean | null | 'pending'>('pending');
  const [battery, setBattery] = useState<number | null | 'pending'>('pending');
  const [isWifi, setIsWifi] = useState<boolean | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [round, setRound] = useState(0);
  const actions = useOfflineActions();

  useEffect(() => {
    setSnapshot(readSnapshot(trail, plan));
    return subscribeChanges(() => setSnapshot(readSnapshot(trail, plan)));
  }, [trail, plan]);

  useEffect(() => {
    let cancelled = false;
    void deps.readBackgroundPermission().then((value) => {
      if (!cancelled) setBackground(value);
    });
    void deps.readBattery().then(
      (value) => {
        if (!cancelled) setBattery(value);
      },
      () => {
        if (!cancelled) setBattery(null);
      },
    );
    void deps.readIsWifi().then((value) => {
      if (!cancelled) setIsWifi(value);
    });
    return () => {
      cancelled = true;
    };
  }, [deps, round]);

  const download = useCallback(async () => {
    const kind = trail !== null ? 'trail' : 'plan';
    const id = trail ?? plan;
    if (id === null) return;
    setDownloading(true);
    setDownloadError(null);
    const error = await actions.download(kind, id, trail);
    setDownloadError(error);
    setDownloading(false);
  }, [actions, trail, plan]);

  const results = useMemo(
    () => evaluateChecks({ offline: snapshot, background, battery }),
    [snapshot, background, battery],
  );
  const refresh = useCallback(() => setRound((value) => value + 1), []);
  return { results, isWifi, downloadError, downloading, download, refresh };
}
