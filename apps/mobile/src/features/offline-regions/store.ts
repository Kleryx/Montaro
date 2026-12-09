import { desc, eq } from 'drizzle-orm';

import { offlineRegions, openAppDatabase, settings, type AppDatabase } from '@/db';

import { DEFAULT_LIMIT_GB, LIMIT_OPTIONS_GB, type LimitGb } from './constants';
import type { Bbox } from './estimate';

export type Region = typeof offlineRegions.$inferSelect;
export type RegionPatch = Partial<Omit<Region, 'id'>>;

const LIMIT_KEY = 'offline_regions.limit_gb';
const AUTO_PAUSED_KEY = 'offline_regions.auto_paused';
const wifiKey = (id: string): string => `offline_regions.wifi_only.${id}`;

let shared: AppDatabase | null = null;

/** The app database, opened once. */
export function getDatabase(): AppDatabase {
  shared ??= openAppDatabase();
  return shared;
}

export function listRegions(db: AppDatabase): Region[] {
  return db.select().from(offlineRegions).orderBy(desc(offlineRegions.createdAt)).all();
}

export function getRegion(db: AppDatabase, id: string): Region | null {
  return db.select().from(offlineRegions).where(eq(offlineRegions.id, id)).get() ?? null;
}

export function insertRegion(db: AppDatabase, region: Region): void {
  db.insert(offlineRegions).values(region).run();
}

export function updateRegion(db: AppDatabase, id: string, patch: RegionPatch): void {
  db.update(offlineRegions).set(patch).where(eq(offlineRegions.id, id)).run();
}

export function deleteRegionRow(db: AppDatabase, id: string): void {
  db.delete(offlineRegions).where(eq(offlineRegions.id, id)).run();
  db.delete(settings).where(eq(settings.key, wifiKey(id))).run();
}

export function parseBbox(json: string): Bbox | null {
  try {
    const value: unknown = JSON.parse(json);
    if (
      Array.isArray(value) &&
      value.length === 4 &&
      value.every((n): n is number => typeof n === 'number' && Number.isFinite(n))
    ) {
      return [value[0] as number, value[1] as number, value[2] as number, value[3] as number];
    }
  } catch {
    // fall through
  }
  return null;
}

function readSetting(db: AppDatabase, key: string): unknown {
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  if (!row) return undefined;
  try {
    return JSON.parse(row.valueJson) as unknown;
  } catch {
    return undefined;
  }
}

function writeSetting(db: AppDatabase, key: string, value: unknown): void {
  const valueJson = JSON.stringify(value);
  db.insert(settings)
    .values({ key, valueJson })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson } })
    .run();
}

export function getLimitGb(db: AppDatabase): LimitGb {
  const value = readSetting(db, LIMIT_KEY);
  return LIMIT_OPTIONS_GB.find((option) => option === value) ?? DEFAULT_LIMIT_GB;
}

export function setLimitGb(db: AppDatabase, gb: LimitGb): void {
  writeSetting(db, LIMIT_KEY, gb);
}

/** "Wi-Fi only" is on unless the user switched it off for that region. */
export function getWifiOnly(db: AppDatabase, id: string): boolean {
  return readSetting(db, wifiKey(id)) !== false;
}

export function setWifiOnly(db: AppDatabase, id: string, value: boolean): void {
  writeSetting(db, wifiKey(id), value);
}

/** Regions paused by the app (connection lost), which it resumes when the connection is back. */
export function getAutoPaused(db: AppDatabase): string[] {
  const value = readSetting(db, AUTO_PAUSED_KEY);
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
}

export function setAutoPaused(db: AppDatabase, ids: readonly string[]): void {
  writeSetting(db, AUTO_PAUSED_KEY, ids);
}
