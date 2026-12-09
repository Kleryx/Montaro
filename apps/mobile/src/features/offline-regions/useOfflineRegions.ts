import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';

import { loadCachedConfig } from '@/features/map';
import { usePreferences } from '@/providers/preferences';

import type { LimitGb } from './constants';
import { gbToBytes } from './estimate';
import { createServiceDeps, currentNetwork, subscribeChanges, toNetwork } from './runtime';
import {
  applyConnectivity,
  deleteRegion,
  OfflineRegionError,
  pauseRegion,
  reattachDownloads,
  resumeRegion,
  updateRegionData,
  usedBytes,
} from './service';
import {
  getDatabase,
  getLimitGb,
  getWifiOnly,
  listRegions,
  setLimitGb,
  type Region,
} from './store';

export interface OfflineRegionsState {
  regions: Region[];
  usedBytes: number;
  limitGb: LimitGb;
  limitBytes: number;
  /** `data_version` of the map on the server or in the saved configuration; `null` if unknown. */
  currentVersion: string | null;
  /** Error code of the last failed action (see `errors` in the translations). */
  error: string | null;
  pause(id: string): Promise<void>;
  resume(id: string): Promise<void>;
  update(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  changeLimit(gb: LimitGb): void;
  isWifiOnly(id: string): boolean;
}

/**
 * Regions from SQLite, kept fresh while the screen is open. It also reconnects to downloads that
 * were running before the app restarted and pauses or resumes them when the connection changes.
 */
export function useOfflineRegions(): OfflineRegionsState {
  const t = useTranslations('mobile-offline');
  const { locale } = usePreferences();
  const title = t('notification.title');
  const bodyTemplate = (name: string): string => t('notification.body', { name });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const deps = useMemo(() => createServiceDeps(locale, { title, body: bodyTemplate }), [locale, title]);
  const db = deps.db;

  const [version, setVersion] = useState(0);
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => subscribeChanges(() => setVersion((value) => value + 1)), []);

  useEffect(() => {
    let alive = true;
    void loadCachedConfig().then((config) => {
      if (alive && config) setCurrentVersion(config.data_version);
    });
    void reattachDownloads(deps).catch(() => undefined);
    const unsubscribe = NetInfo.addEventListener((state) => {
      void applyConnectivity(deps, toNetwork(state)).catch(() => undefined);
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [deps]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof OfflineRegionError ? caught.code : 'download_failed');
    }
  }, []);

  // `version` makes the list read again after every change.
  const regions = useMemo(() => listRegions(db), [db, version]);
  const limitGb = useMemo(() => getLimitGb(db), [db, version]);

  return {
    regions,
    usedBytes: usedBytes(regions),
    limitGb,
    limitBytes: gbToBytes(limitGb),
    currentVersion,
    error,
    pause: (id) => run(() => pauseRegion(deps, id)),
    resume: (id) => run(async () => resumeRegion(deps, id, await currentNetwork())),
    update: (id) => run(async () => updateRegionData(deps, id, await currentNetwork())),
    remove: (id) => run(() => deleteRegion(deps, id)),
    changeLimit(gb) {
      setLimitGb(db, gb);
      setVersion((value) => value + 1);
    },
    isWifiOnly: (id) => getWifiOnly(db, id),
  };
}
