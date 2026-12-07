/**
 * Migrations shipped inside the app, applied in order and recorded in `schema_migrations`.
 * Never edit a migration that has shipped: add a new one with the next version number.
 * They run through a tiny driver so the same code works on `expo-sqlite` and, in tests,
 * on `better-sqlite3`.
 */

export interface SqlDriver {
  exec(sql: string): void;
  all<T>(sql: string): T[];
}

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

const OFFLINE = "'none', 'queued', 'downloading', 'ready', 'error'";

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
CREATE TABLE saved_trails (
  trail_id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  detail_json TEXT,
  profile_json TEXT,
  saved_at INTEGER NOT NULL,
  offline_status TEXT NOT NULL DEFAULT 'none' CHECK (offline_status IN (${OFFLINE})),
  offline_pack_names_json TEXT NOT NULL DEFAULT '[]',
  data_updated_at INTEGER
);
CREATE TABLE saved_plans (
  plan_id TEXT PRIMARY KEY NOT NULL,
  json TEXT NOT NULL,
  offline_status TEXT NOT NULL DEFAULT 'none' CHECK (offline_status IN (${OFFLINE})),
  offline_pack_names_json TEXT NOT NULL DEFAULT '[]',
  data_updated_at INTEGER
);
CREATE TABLE pois_cache (
  id TEXT PRIMARY KEY NOT NULL,
  trail_id TEXT,
  plan_id TEXT,
  json TEXT NOT NULL,
  cached_at INTEGER NOT NULL
);
CREATE INDEX ix_pois_cache_trail ON pois_cache (trail_id);
CREATE INDEX ix_pois_cache_plan ON pois_cache (plan_id);
CREATE TABLE offline_regions (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  bbox_json TEXT NOT NULL,
  min_zoom INTEGER NOT NULL,
  max_zoom INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'downloading', 'paused', 'ready', 'error')),
  size_bytes INTEGER NOT NULL DEFAULT 0,
  pack_name TEXT,
  data_version TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE activities_local (
  client_id TEXT PRIMARY KEY NOT NULL,
  server_id TEXT,
  type TEXT NOT NULL,
  name TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  status TEXT NOT NULL DEFAULT 'recording'
    CHECK (status IN ('recording', 'paused', 'finished', 'queued', 'synced', 'error')),
  visibility TEXT NOT NULL DEFAULT 'private',
  stats_json TEXT,
  error TEXT
);
CREATE TABLE activity_points (
  client_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  lon REAL NOT NULL,
  lat REAL NOT NULL,
  ele REAL,
  t INTEGER NOT NULL,
  accuracy REAL
);
CREATE INDEX ix_activity_points_client_seq ON activity_points (client_id, seq);
CREATE TABLE outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  kind TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  body_json TEXT,
  dedupe_key TEXT,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER,
  last_error TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'error'))
);
CREATE UNIQUE INDEX outbox_dedupe_key_unique ON outbox (dedupe_key);
CREATE TABLE live_share_queue (
  share_id TEXT NOT NULL,
  lon REAL NOT NULL,
  lat REAL NOT NULL,
  accuracy REAL,
  recorded_at INTEGER NOT NULL,
  battery REAL
);
CREATE TABLE signal_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  lon REAL NOT NULL,
  lat REAL NOT NULL,
  recorded_at INTEGER NOT NULL,
  network_type TEXT,
  level INTEGER,
  carrier TEXT,
  uploaded INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL
);
`,
  },
];

const VERSIONS_TABLE = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
)`;

export function currentVersion(driver: SqlDriver): number {
  driver.exec(VERSIONS_TABLE);
  const rows = driver.all<{ version: number | null }>(
    'SELECT MAX(version) AS version FROM schema_migrations',
  );
  return rows[0]?.version ?? 0;
}

/**
 * Applies every migration newer than the database's version, each in its own transaction.
 * A failing migration is rolled back and its error is thrown: the app must not run on a
 * half-migrated database. Returns the versions applied.
 */
export function migrate(
  driver: SqlDriver,
  migrations: readonly Migration[] = MIGRATIONS,
  now: () => number = Date.now,
): number[] {
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const versions = new Set<number>();
  for (const migration of sorted) {
    if (!Number.isInteger(migration.version) || migration.version < 1) {
      throw new Error(`Invalid migration version: ${String(migration.version)}`);
    }
    if (versions.has(migration.version)) {
      throw new Error(`Duplicate migration version: ${migration.version}`);
    }
    versions.add(migration.version);
  }

  const applied: number[] = [];
  const done = currentVersion(driver);
  for (const migration of sorted) {
    if (migration.version <= done) continue;
    driver.exec('BEGIN');
    try {
      driver.exec(migration.sql);
      driver.exec(
        `INSERT INTO schema_migrations (version, name, applied_at) VALUES (${migration.version}, '${migration.name.replace(/'/g, "''")}', ${Math.trunc(now())})`,
      );
      driver.exec('COMMIT');
    } catch (error) {
      driver.exec('ROLLBACK');
      throw error;
    }
    applied.push(migration.version);
  }
  return applied;
}
