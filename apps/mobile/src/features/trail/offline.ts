import { eq } from 'drizzle-orm';

import { openAppDatabase, savedTrails, type AppDatabase } from '@/db';

import { profileSchema, trailDetailSchema, type TrailDetail, type TrailProfile } from './api';

let database: AppDatabase | null = null;

/** The app database, opened on first use (the app has no shared provider for it yet). */
export function getDatabase(): AppDatabase {
  database ??= openAppDatabase();
  return database;
}

export interface OfflineTrail {
  trail: TrailDetail;
  profile: TrailProfile | null;
  /** Epoch milliseconds when the data was saved on the phone; `null` when unknown. */
  savedAt: number | null;
}

function parseJson(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * The trail saved on the phone (`saved_trails`), or `null` when it is not saved, has no detail
 * data, or the stored data is damaged. Nothing is made up to fill a gap.
 */
export function loadOfflineTrail(slug: string, db: AppDatabase | null = null): OfflineTrail | null {
  try {
    const row = (db ?? getDatabase())
      .select()
      .from(savedTrails)
      .where(eq(savedTrails.slug, slug))
      .get();
    if (!row || row.detailJson === null) return null;
    const detail = trailDetailSchema.safeParse(parseJson(row.detailJson));
    if (!detail.success) return null;
    const profile = profileSchema.safeParse(parseJson(row.profileJson));
    return {
      trail: detail.data,
      profile: profile.success ? profile.data : null,
      savedAt: row.dataUpdatedAt ?? row.savedAt,
    };
  } catch {
    return null;
  }
}
