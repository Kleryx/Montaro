import { useCallback, useEffect, useMemo, useState } from 'react';

import { usePreferences } from '@/providers/preferences';

import { createOfflineDeps } from './runtime';
import {
  deleteOffline,
  OfflineSaveError,
  savePlanOffline,
  saveTrailOffline,
  type OfflineErrorCode,
} from './service';
import {
  getDatabase,
  getMeta,
  listPlanRows,
  listTrailRows,
  subscribeChanges,
  type ItemKind,
  type ItemMeta,
} from './store';
import type { OfflineStatus } from '@/db';

export interface OfflineItem {
  kind: ItemKind;
  id: string;
  slug: string | null;
  status: OfflineStatus;
  meta: ItemMeta;
  /** Epoch milliseconds when the data was last downloaded; `null` when unknown. */
  updatedAt: number | null;
  /** The saved summary or plan, as stored; `null` when damaged. */
  json: unknown;
}

function parse(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Everything kept on the phone for offline use, refreshed when the database changes. */
export function useOfflineItems(): OfflineItem[] {
  const [version, setVersion] = useState(0);
  useEffect(() => subscribeChanges(() => setVersion((value) => value + 1)), []);
  return useMemo(() => {
    void version;
    try {
      const db = getDatabase();
      const trails = listTrailRows(db).map<OfflineItem>((row) => ({
        kind: 'trail',
        id: row.trailId,
        slug: row.slug,
        status: row.offlineStatus,
        meta: getMeta(db, 'trail', row.trailId),
        updatedAt: row.dataUpdatedAt ?? null,
        json: parse(row.summaryJson),
      }));
      const plans = listPlanRows(db).map<OfflineItem>((row) => ({
        kind: 'plan',
        id: row.planId,
        slug: null,
        status: row.offlineStatus,
        meta: getMeta(db, 'plan', row.planId),
        updatedAt: row.dataUpdatedAt ?? null,
        json: parse(row.json),
      }));
      return [...trails, ...plans];
    } catch {
      return [];
    }
  }, [version]);
}

export interface OfflineActions {
  /** Downloads (or downloads again). Returns the error code, or `null` when the download started. */
  download(kind: ItemKind, id: string, slug: string | null): Promise<OfflineErrorCode | null>;
  remove(kind: ItemKind, id: string): Promise<void>;
}

export function useOfflineActions(): OfflineActions {
  const { locale } = usePreferences();
  const deps = useMemo(() => createOfflineDeps(locale), [locale]);
  const download = useCallback<OfflineActions['download']>(
    async (kind, id, slug) => {
      try {
        if (kind === 'trail' && slug) await saveTrailOffline(deps, slug);
        else if (kind === 'plan') await savePlanOffline(deps, id);
        return null;
      } catch (error) {
        return error instanceof OfflineSaveError ? error.code : 'download_failed';
      }
    },
    [deps],
  );
  const remove = useCallback<OfflineActions['remove']>(
    (kind, id) => deleteOffline(deps, kind, id),
    [deps],
  );
  return { download, remove };
}
