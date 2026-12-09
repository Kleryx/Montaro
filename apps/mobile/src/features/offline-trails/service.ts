import type { AppDatabase } from '@/db';
import type { PackGateway, PackHandlers, PackProgress } from '@/features/offline-regions/packs';

import {
  fetchEmergencyPois,
  fetchPlan,
  fetchProfileJson,
  fetchTrailVersioned,
  type NearbyPoi,
} from './api';
import { corridorPacks, keyPoints, MAX_ZOOM, MIN_ZOOM, type CorridorPack, type Position } from './corridor';
import {
  deleteRow,
  emitChanged,
  getMeta,
  getPlanRow,
  getTrailRow,
  listPlanRows,
  listTrailRows,
  parsePackNames,
  patchStatus,
  replacePois,
  setMeta,
  upsertPlanRow,
  upsertTrailRow,
  type ItemKind,
} from './store';

export interface OfflineDeps {
  db: AppDatabase;
  gateway: PackGateway;
  /** The local map style the packs are downloaded for. */
  resolveStyle(): Promise<{ styleUri: string }>;
  now(): number;
}

export type OfflineErrorCode =
  | 'retired'
  | 'no_geometry'
  | 'style_unavailable'
  | 'landmarks_failed'
  | 'download_failed'
  | 'network_error';

export class OfflineSaveError extends Error {
  readonly code: OfflineErrorCode;

  constructor(code: OfflineErrorCode) {
    super(code);
    this.name = 'OfflineSaveError';
    this.code = code;
  }
}

const keyOf = (kind: ItemKind, id: string): string => `${kind}:${id}`;

/** Progress of the packs of each item being downloaded (lost on restart; see `reattachOffline`). */
const running = new Map<string, Map<string, { bytes: number; complete: boolean }>>();

function fail(deps: OfflineDeps, kind: ItemKind, id: string, code: OfflineErrorCode): never {
  running.delete(keyOf(kind, id));
  patchStatus(deps.db, kind, id, 'error');
  setMeta(deps.db, kind, id, { error: code });
  emitChanged();
  throw new OfflineSaveError(code);
}

function handlersFor(deps: OfflineDeps, kind: ItemKind, id: string, packName: string): PackHandlers {
  return {
    onProgress(progress: PackProgress): void {
      const state = running.get(keyOf(kind, id));
      const entry = state?.get(packName);
      if (!state || !entry) return;
      entry.bytes = progress.completedBytes;
      if (progress.complete) entry.complete = true;
      const all = [...state.values()];
      const sizeBytes = all.reduce((sum, item) => sum + item.bytes, 0);
      if (all.every((item) => item.complete)) {
        running.delete(keyOf(kind, id));
        patchStatus(deps.db, kind, id, 'ready');
        setMeta(deps.db, kind, id, { sizeBytes, error: null });
      } else {
        setMeta(deps.db, kind, id, { sizeBytes });
      }
      emitChanged();
    },
    onError(): void {
      const state = running.get(keyOf(kind, id));
      if (!state) return;
      running.delete(keyOf(kind, id));
      patchStatus(deps.db, kind, id, 'error');
      setMeta(deps.db, kind, id, { error: 'download_failed' });
      emitChanged();
    },
  };
}

async function startPacks(
  deps: OfflineDeps,
  kind: ItemKind,
  id: string,
  packs: readonly CorridorPack[],
): Promise<void> {
  let styleUri: string;
  try {
    styleUri = (await deps.resolveStyle()).styleUri;
  } catch {
    return fail(deps, kind, id, 'style_unavailable');
  }
  const names = packs.map((pack) => pack.packName);
  running.set(
    keyOf(kind, id),
    new Map(names.map((name) => [name, { bytes: 0, complete: false }])),
  );
  patchStatus(deps.db, kind, id, 'downloading', names);
  setMeta(deps.db, kind, id, { error: null, sizeBytes: 0 });
  emitChanged();
  try {
    for (const pack of packs) {
      await deps.gateway.create(
        {
          packName: pack.packName,
          styleUri,
          bbox: pack.bbox,
          minZoom: MIN_ZOOM,
          maxZoom: MAX_ZOOM,
        },
        handlersFor(deps, kind, id, pack.packName),
      );
    }
  } catch {
    return fail(deps, kind, id, 'download_failed');
  }
}

/** Landmarks within 10 km of the start, the end and the highest point, without duplicates. */
async function collectLandmarks(lines: readonly (readonly Position[])[]): Promise<NearbyPoi[]> {
  const points = keyPoints(lines);
  const centers = [points.start, points.end, points.highest].filter(
    (point): point is readonly [number, number] => point !== null,
  );
  const unique = centers.filter(
    (point, index) => centers.findIndex((p) => p[0] === point[0] && p[1] === point[1]) === index,
  );
  const results = await Promise.all(unique.map(([lon, lat]) => fetchEmergencyPois(lon, lat)));
  const seen = new Set<string>();
  const merged: NearbyPoi[] = [];
  for (const poi of results.flat()) {
    const key = poi.id ?? `${poi.category}:${poi.geometry.coordinates.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(poi);
  }
  return merged;
}

async function removePacks(deps: OfflineDeps, names: readonly string[]): Promise<void> {
  for (const name of names) await deps.gateway.remove(name).catch(() => undefined);
}

/**
 * Makes a trail available offline: details, profile and places in SQLite, emergency landmarks in
 * `pois_cache`, and the map packs along the trail. Every failure is stored as `error` and thrown;
 * nothing reports a success that did not happen.
 */
export async function saveTrailOffline(deps: OfflineDeps, slug: string): Promise<void> {
  let fetched;
  try {
    fetched = await fetchTrailVersioned(slug, null);
  } catch {
    throw new OfflineSaveError('network_error');
  }
  if (fetched.kind !== 'ok') {
    const known = listTrailRows(deps.db).find((row) => row.slug === slug);
    if (known) setMeta(deps.db, 'trail', known.trailId, { retired: true });
    emitChanged();
    throw new OfflineSaveError('retired');
  }
  const trail = fetched.trail;
  const id = trail.id;
  const profile = await fetchProfileJson(slug).catch(() => null);
  const previous = getTrailRow(deps.db, id);
  const now = deps.now();
  const oldPacks = previous ? parsePackNames(previous.offlinePackNamesJson) : [];
  await removePacks(deps, oldPacks);
  upsertTrailRow(deps.db, {
    trailId: id,
    slug: trail.slug,
    summaryJson: fetched.json,
    detailJson: fetched.json,
    profileJson: profile?.json ?? null,
    savedAt: previous?.savedAt ?? now,
    offlineStatus: 'queued',
    offlinePackNamesJson: '[]',
    dataUpdatedAt: now,
  });
  setMeta(deps.db, 'trail', id, {
    version: fetched.etag,
    updateAvailable: false,
    retired: false,
    error: null,
  });
  emitChanged();

  const lines = trail.geometry?.coordinates ?? [];
  const packs = corridorPacks('trail', id, lines);
  if (packs.length === 0) fail(deps, 'trail', id, 'no_geometry');
  try {
    replacePois(deps.db, 'trail', id, await collectLandmarks(lines), now);
  } catch {
    fail(deps, 'trail', id, 'landmarks_failed');
  }
  await startPacks(deps, 'trail', id, packs);
}

/** The same as `saveTrailOffline`, on the geometry of a saved plan. */
export async function savePlanOffline(deps: OfflineDeps, planId: string): Promise<void> {
  let fetched;
  try {
    fetched = await fetchPlan(planId);
  } catch {
    throw new OfflineSaveError('network_error');
  }
  const previous = getPlanRow(deps.db, planId);
  const now = deps.now();
  await removePacks(deps, previous ? parsePackNames(previous.offlinePackNamesJson) : []);
  upsertPlanRow(deps.db, {
    planId,
    json: fetched.json,
    offlineStatus: 'queued',
    offlinePackNamesJson: '[]',
    dataUpdatedAt: now,
  });
  setMeta(deps.db, 'plan', planId, { error: null });
  emitChanged();

  const lines = [fetched.plan.geometry.coordinates];
  const packs = corridorPacks('plan', planId, lines);
  if (packs.length === 0) fail(deps, 'plan', planId, 'no_geometry');
  try {
    replacePois(deps.db, 'plan', planId, await collectLandmarks(lines), now);
  } catch {
    fail(deps, 'plan', planId, 'landmarks_failed');
  }
  await startPacks(deps, 'plan', planId, packs);
}

/** Deletes the map packs and the rows of a trail or plan; the server-side saving is untouched. */
export async function deleteOffline(deps: OfflineDeps, kind: ItemKind, id: string): Promise<void> {
  const row = kind === 'trail' ? getTrailRow(deps.db, id) : getPlanRow(deps.db, id);
  if (!row) return;
  await removePacks(deps, parsePackNames(row.offlinePackNamesJson));
  running.delete(keyOf(kind, id));
  deleteRow(deps.db, kind, id);
  emitChanged();
}

/**
 * With internet: asks for each trail kept on the phone whether its data changed (`ETag` from
 * `updated_at`) or whether it was retired. Trails that failed to answer are left as they are.
 */
export async function checkTrailUpdates(deps: OfflineDeps): Promise<void> {
  for (const row of listTrailRows(deps.db)) {
    if (row.offlineStatus === 'queued' || row.offlineStatus === 'downloading') continue;
    const meta = getMeta(deps.db, 'trail', row.trailId);
    try {
      const result = await fetchTrailVersioned(row.slug, meta.version ?? null);
      if (result.kind === 'retired') setMeta(deps.db, 'trail', row.trailId, { retired: true });
      else if (result.kind === 'ok' && meta.version && result.etag && result.etag !== meta.version) {
        setMeta(deps.db, 'trail', row.trailId, { updateAvailable: true });
      }
    } catch {
      // Unknown stays unknown: no badge is shown or removed on a failed check.
    }
  }
  emitChanged();
}

/** After a restart the native packs keep downloading: listen to them again, or mark an error. */
export async function reattachOffline(deps: OfflineDeps): Promise<void> {
  const items: { kind: ItemKind; id: string; names: string[] }[] = [
    ...listTrailRows(deps.db)
      .filter((row) => row.offlineStatus === 'downloading')
      .map((row) => ({ kind: 'trail' as const, id: row.trailId, names: parsePackNames(row.offlinePackNamesJson) })),
    ...listPlanRows(deps.db)
      .filter((row) => row.offlineStatus === 'downloading')
      .map((row) => ({ kind: 'plan' as const, id: row.planId, names: parsePackNames(row.offlinePackNamesJson) })),
  ];
  for (const item of items) {
    if (running.has(keyOf(item.kind, item.id))) continue;
    running.set(
      keyOf(item.kind, item.id),
      new Map(item.names.map((name) => [name, { bytes: 0, complete: false }])),
    );
    for (const name of item.names) {
      const attached = await deps.gateway
        .attach(name, handlersFor(deps, item.kind, item.id, name))
        .catch(() => false);
      if (!attached) {
        running.delete(keyOf(item.kind, item.id));
        patchStatus(deps.db, item.kind, item.id, 'error');
        setMeta(deps.db, item.kind, item.id, { error: 'download_failed' });
        break;
      }
    }
  }
  emitChanged();
}
