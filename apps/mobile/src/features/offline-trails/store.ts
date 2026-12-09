import { eq } from 'drizzle-orm';

import {
  openAppDatabase,
  poisCache,
  savedPlans,
  savedTrails,
  settings,
  type AppDatabase,
  type OfflineStatus,
} from '@/db';

export type ItemKind = 'trail' | 'plan';
export type SavedTrailRow = typeof savedTrails.$inferSelect;
export type SavedPlanRow = typeof savedPlans.$inferSelect;

let shared: AppDatabase | null = null;

/** The app database, opened once. */
export function getDatabase(): AppDatabase {
  shared ??= openAppDatabase();
  return shared;
}

const listeners = new Set<() => void>();

/** Subscribes to changes of the offline data; returns the unsubscribe function. */
export function subscribeChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitChanged(): void {
  for (const listener of listeners) listener();
}

/** What is kept next to a row that has no column for it. Missing values mean unknown. */
export interface ItemMeta {
  sizeBytes?: number;
  /** The `ETag` of the trail data that was downloaded. */
  version?: string | null;
  updateAvailable?: boolean;
  retired?: boolean;
  /** Machine code of the last failure. */
  error?: string | null;
}

const metaKey = (kind: ItemKind, id: string): string => `offline_item.${kind}.${id}`;

export function getMeta(db: AppDatabase, kind: ItemKind, id: string): ItemMeta {
  const row = db.select().from(settings).where(eq(settings.key, metaKey(kind, id))).get();
  if (!row) return {};
  try {
    const value: unknown = JSON.parse(row.valueJson);
    return value && typeof value === 'object' ? (value as ItemMeta) : {};
  } catch {
    return {};
  }
}

export function setMeta(db: AppDatabase, kind: ItemKind, id: string, patch: ItemMeta): void {
  const valueJson = JSON.stringify({ ...getMeta(db, kind, id), ...patch });
  db.insert(settings)
    .values({ key: metaKey(kind, id), valueJson })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson } })
    .run();
}

export function deleteMeta(db: AppDatabase, kind: ItemKind, id: string): void {
  db.delete(settings).where(eq(settings.key, metaKey(kind, id))).run();
}

export function listTrailRows(db: AppDatabase): SavedTrailRow[] {
  return db.select().from(savedTrails).all();
}

export function listPlanRows(db: AppDatabase): SavedPlanRow[] {
  return db.select().from(savedPlans).all();
}

export function getTrailRow(db: AppDatabase, trailId: string): SavedTrailRow | null {
  return db.select().from(savedTrails).where(eq(savedTrails.trailId, trailId)).get() ?? null;
}

export function getPlanRow(db: AppDatabase, planId: string): SavedPlanRow | null {
  return db.select().from(savedPlans).where(eq(savedPlans.planId, planId)).get() ?? null;
}

export function upsertTrailRow(db: AppDatabase, row: SavedTrailRow): void {
  const { trailId, ...rest } = row;
  db.insert(savedTrails)
    .values(row)
    .onConflictDoUpdate({ target: savedTrails.trailId, set: rest })
    .run();
  void trailId;
}

export function upsertPlanRow(db: AppDatabase, row: SavedPlanRow): void {
  const { planId, ...rest } = row;
  db.insert(savedPlans)
    .values(row)
    .onConflictDoUpdate({ target: savedPlans.planId, set: rest })
    .run();
  void planId;
}

export function patchStatus(
  db: AppDatabase,
  kind: ItemKind,
  id: string,
  offlineStatus: OfflineStatus,
  packNames?: readonly string[],
): void {
  const set = {
    offlineStatus,
    ...(packNames ? { offlinePackNamesJson: JSON.stringify(packNames) } : {}),
  };
  if (kind === 'trail') db.update(savedTrails).set(set).where(eq(savedTrails.trailId, id)).run();
  else db.update(savedPlans).set(set).where(eq(savedPlans.planId, id)).run();
}

export function deleteRow(db: AppDatabase, kind: ItemKind, id: string): void {
  if (kind === 'trail') db.delete(savedTrails).where(eq(savedTrails.trailId, id)).run();
  else db.delete(savedPlans).where(eq(savedPlans.planId, id)).run();
  deletePois(db, kind, id);
  deleteMeta(db, kind, id);
}

export function deletePois(db: AppDatabase, kind: ItemKind, id: string): void {
  if (kind === 'trail') db.delete(poisCache).where(eq(poisCache.trailId, id)).run();
  else db.delete(poisCache).where(eq(poisCache.planId, id)).run();
}

export interface PoiRecord {
  id?: string;
  [key: string]: unknown;
}

/** Replaces the emergency landmarks kept for a trail or plan. */
export function replacePois(
  db: AppDatabase,
  kind: ItemKind,
  id: string,
  pois: readonly PoiRecord[],
  now: number,
): void {
  deletePois(db, kind, id);
  const seen = new Set<string>();
  pois.forEach((poi, index) => {
    const key = `${kind}:${id}:${poi.id ?? `n${index}`}`;
    if (seen.has(key)) return;
    seen.add(key);
    db.insert(poisCache)
      .values({
        id: key,
        trailId: kind === 'trail' ? id : null,
        planId: kind === 'plan' ? id : null,
        json: JSON.stringify(poi),
        cachedAt: now,
      })
      .run();
  });
}

export function countPois(db: AppDatabase, kind: ItemKind, id: string): number {
  const rows =
    kind === 'trail'
      ? db.select({ id: poisCache.id }).from(poisCache).where(eq(poisCache.trailId, id)).all()
      : db.select({ id: poisCache.id }).from(poisCache).where(eq(poisCache.planId, id)).all();
  return rows.length;
}

export function parsePackNames(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
