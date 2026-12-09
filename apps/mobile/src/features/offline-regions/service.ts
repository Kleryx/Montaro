import type { AppDatabase } from '@/db';

import { checkDownload, estimateRegion, gbToBytes, type Bbox, type CheckFailure } from './estimate';
import type { PackGateway, PackProgress } from './packs';
import {
  deleteRegionRow,
  getAutoPaused,
  getLimitGb,
  getRegion,
  getWifiOnly,
  insertRegion,
  listRegions,
  parseBbox,
  setAutoPaused,
  setWifiOnly,
  updateRegion,
  type Region,
} from './store';

export interface ResolvedStyle {
  styleUri: string;
  dataVersion: string;
  maxBounds: Bbox;
}

export interface Network {
  online: boolean;
  wifi: boolean;
}

export interface ServiceDeps {
  db: AppDatabase;
  gateway: PackGateway;
  /** The local style (and the `data_version` and `max_bounds` it was built from). */
  resolveStyle(): Promise<ResolvedStyle>;
  /** Free space on the phone in bytes, or `null` when unknown. */
  freeBytes(): number | null;
  now(): number;
  newId(): string;
  /** Local notification at the end of a download; never asks for permission. */
  notifyFinished(region: Region): Promise<void>;
  /** Called after every change in the database so the screens refresh. */
  changed(): void;
}

export interface NewRegionInput {
  name: string;
  bbox: Bbox;
  minZoom: number;
  maxZoom: number;
  wifiOnly: boolean;
}

export class OfflineRegionError extends Error {
  readonly code: CheckFailure | 'style_unavailable' | 'download_failed';

  constructor(code: OfflineRegionError['code']) {
    super(code);
    this.name = 'OfflineRegionError';
    this.code = code;
  }
}

function packNameOf(id: string): string {
  return `montaro-region-${id}`;
}

/** Bytes the regions take or will take: real size when ready, the estimate while unfinished. */
export function usedBytes(regions: readonly Region[]): number {
  let total = 0;
  for (const region of regions) {
    if (region.status === 'ready') {
      total += region.sizeBytes;
      continue;
    }
    const bbox = parseBbox(region.bboxJson);
    const estimated = bbox ? estimateRegion(bbox, region.minZoom, region.maxZoom).bytes : 0;
    total += Math.max(region.sizeBytes, estimated);
  }
  return total;
}

/** Checks a new region against area, space and the total limit; throws `OfflineRegionError`. */
export async function validateNewRegion(deps: ServiceDeps, input: NewRegionInput) {
  let style: ResolvedStyle;
  try {
    style = await deps.resolveStyle();
  } catch {
    throw new OfflineRegionError('style_unavailable');
  }
  const result = checkDownload({
    name: input.name,
    bbox: input.bbox,
    minZoom: input.minZoom,
    maxZoom: input.maxZoom,
    maxBounds: style.maxBounds,
    freeBytes: deps.freeBytes(),
    usedBytes: usedBytes(listRegions(deps.db)),
    limitBytes: gbToBytes(getLimitGb(deps.db)),
  });
  if (!result.ok) throw new OfflineRegionError(result.code);
  return { estimate: result.estimate, style };
}

function handlersFor(deps: ServiceDeps, id: string, dataVersion: string) {
  return {
    onProgress(progress: PackProgress): void {
      onProgress(deps, id, dataVersion, progress);
    },
    onError(): void {
      const region = getRegion(deps.db, id);
      if (!region || region.status === 'ready') return;
      updateRegion(deps.db, id, { status: 'error', updatedAt: deps.now() });
      deps.changed();
    },
  };
}

function onProgress(
  deps: ServiceDeps,
  id: string,
  dataVersion: string,
  progress: PackProgress,
): void {
  const region = getRegion(deps.db, id);
  if (!region || region.status === 'ready') return;
  if (progress.complete) {
    updateRegion(deps.db, id, {
      status: 'ready',
      sizeBytes: progress.completedBytes,
      dataVersion,
      updatedAt: deps.now(),
    });
    deps.changed();
    const ready = getRegion(deps.db, id);
    if (ready) void deps.notifyFinished(ready).catch(() => undefined);
    return;
  }
  // A late event must not bring a paused region back to "downloading".
  updateRegion(deps.db, id, { sizeBytes: progress.completedBytes });
  deps.changed();
}

async function beginPack(deps: ServiceDeps, region: Region): Promise<void> {
  const bbox = parseBbox(region.bboxJson);
  if (!bbox) {
    updateRegion(deps.db, region.id, { status: 'error', updatedAt: deps.now() });
    deps.changed();
    throw new OfflineRegionError('download_failed');
  }
  let style: ResolvedStyle;
  try {
    style = await deps.resolveStyle();
  } catch {
    updateRegion(deps.db, region.id, { status: 'error', updatedAt: deps.now() });
    deps.changed();
    throw new OfflineRegionError('style_unavailable');
  }
  const packName = region.packName ?? packNameOf(region.id);
  updateRegion(deps.db, region.id, { status: 'downloading', packName, updatedAt: deps.now() });
  deps.changed();
  try {
    await deps.gateway.create(
      { packName, styleUri: style.styleUri, bbox, minZoom: region.minZoom, maxZoom: region.maxZoom },
      handlersFor(deps, region.id, style.dataVersion),
    );
  } catch {
    updateRegion(deps.db, region.id, { status: 'error', updatedAt: deps.now() });
    deps.changed();
    throw new OfflineRegionError('download_failed');
  }
}

/**
 * Saves a new region and starts it. When "Wi-Fi only" is on and the phone is not on Wi-Fi (or it
 * is offline), the region waits paused and starts by itself when the condition is met.
 */
export async function startRegion(
  deps: ServiceDeps,
  input: NewRegionInput,
  network: Network,
): Promise<Region> {
  await validateNewRegion(deps, input);
  const now = deps.now();
  const id = deps.newId();
  const region: Region = {
    id,
    name: input.name.trim(),
    bboxJson: JSON.stringify(input.bbox),
    minZoom: input.minZoom,
    maxZoom: input.maxZoom,
    status: 'queued',
    sizeBytes: 0,
    packName: packNameOf(id),
    dataVersion: null,
    createdAt: now,
    updatedAt: now,
  };
  insertRegion(deps.db, region);
  setWifiOnly(deps.db, id, input.wifiOnly);
  deps.changed();
  if (!allowed(network, input.wifiOnly)) {
    updateRegion(deps.db, id, { status: 'paused' });
    setAutoPaused(deps.db, [...getAutoPaused(deps.db), id]);
    deps.changed();
    return { ...region, status: 'paused' };
  }
  await beginPack(deps, region);
  return getRegion(deps.db, id) ?? region;
}

function allowed(network: Network, wifiOnly: boolean): boolean {
  return network.online && (!wifiOnly || network.wifi);
}

function forget(deps: ServiceDeps, id: string): void {
  const ids = getAutoPaused(deps.db);
  if (ids.includes(id)) setAutoPaused(deps.db, ids.filter((x) => x !== id));
}

/** Pause by the user (`auto` false) or by the app after the connection was lost. */
export async function pauseRegion(deps: ServiceDeps, id: string, auto = false): Promise<void> {
  const region = getRegion(deps.db, id);
  if (!region || region.status !== 'downloading') return;
  if (region.packName) await deps.gateway.pause(region.packName).catch(() => false);
  updateRegion(deps.db, id, { status: 'paused', updatedAt: deps.now() });
  if (auto) {
    const ids = getAutoPaused(deps.db);
    if (!ids.includes(id)) setAutoPaused(deps.db, [...ids, id]);
  } else {
    forget(deps, id);
  }
  deps.changed();
}

export async function resumeRegion(deps: ServiceDeps, id: string, network: Network): Promise<void> {
  const region = getRegion(deps.db, id);
  if (!region || (region.status !== 'paused' && region.status !== 'error')) return;
  forget(deps, id);
  if (!network.online) throw new OfflineRegionError('download_failed');
  if (region.packName && region.status === 'paused') {
    const resumed = await deps.gateway.resume(region.packName).catch(() => false);
    if (resumed) {
      updateRegion(deps.db, id, { status: 'downloading', updatedAt: deps.now() });
      deps.changed();
      return;
    }
  }
  // The pack is gone (or the last try failed): download it again from the start.
  if (region.packName) await deps.gateway.remove(region.packName).catch(() => undefined);
  await beginPack(deps, { ...region, sizeBytes: 0 });
}

export async function deleteRegion(deps: ServiceDeps, id: string): Promise<void> {
  const region = getRegion(deps.db, id);
  if (!region) return;
  if (region.packName) await deps.gateway.remove(region.packName);
  forget(deps, id);
  deleteRegionRow(deps.db, id);
  deps.changed();
}

/** Downloads the region again with the current map data (`data_version` differs). */
export async function updateRegionData(
  deps: ServiceDeps,
  id: string,
  network: Network,
): Promise<void> {
  const region = getRegion(deps.db, id);
  if (!region || region.status !== 'ready') return;
  if (!allowed(network, getWifiOnly(deps.db, id))) throw new OfflineRegionError('download_failed');
  if (region.packName) await deps.gateway.remove(region.packName);
  updateRegion(deps.db, id, { status: 'queued', sizeBytes: 0, updatedAt: deps.now() });
  deps.changed();
  await beginPack(deps, { ...region, status: 'queued', sizeBytes: 0 });
}

/** An update is offered only when both versions are known and differ. */
export function needsUpdate(region: Region, currentVersion: string | null): boolean {
  return (
    region.status === 'ready' &&
    currentVersion !== null &&
    region.dataVersion !== null &&
    region.dataVersion !== currentVersion
  );
}

/**
 * Connection changes: pauses running downloads that lost the connection (or Wi-Fi, when the
 * region is Wi-Fi only) and resumes the ones the app paused when the connection is back.
 */
export async function applyConnectivity(deps: ServiceDeps, network: Network): Promise<void> {
  for (const region of listRegions(deps.db)) {
    if (region.status === 'downloading' && !allowed(network, getWifiOnly(deps.db, region.id))) {
      await pauseRegion(deps, region.id, true);
    }
  }
  for (const id of getAutoPaused(deps.db)) {
    const region = getRegion(deps.db, id);
    if (!region || region.status !== 'paused') {
      forget(deps, id);
      continue;
    }
    if (allowed(network, getWifiOnly(deps.db, id))) {
      await resumeRegion(deps, id, network).catch(() => undefined);
    }
  }
}

/**
 * After the app restarts, native packs keep downloading but their listeners are gone: attach
 * them again, or mark the region paused when its pack no longer exists.
 */
export async function reattachDownloads(deps: ServiceDeps): Promise<void> {
  const style = await deps.resolveStyle().catch(() => null);
  for (const region of listRegions(deps.db)) {
    if (region.status !== 'downloading' || !region.packName) continue;
    const attached = style
      ? await deps.gateway
          .attach(region.packName, handlersFor(deps, region.id, style.dataVersion))
          .catch(() => false)
      : false;
    if (!attached) updateRegion(deps.db, region.id, { status: 'paused' });
  }
  deps.changed();
}
