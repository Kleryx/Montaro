/** @jest-environment node */
import Database from 'better-sqlite3';

import { MIGRATIONS, currentVersion, migrate, type Migration } from '../migrations';
import { createTestDatabase, driverOf } from '../test-utils';

const tableNames = (sqlite: Database.Database) =>
  (sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
    .map((r) => r.name)
    .sort();

describe('migrations', () => {
  it('builds the full schema from an empty database and records the version', () => {
    const sqlite = new Database(':memory:');
    const applied = migrate(driverOf(sqlite), MIGRATIONS, () => 1000);
    expect(applied).toEqual(MIGRATIONS.map((m) => m.version));
    expect(tableNames(sqlite)).toEqual(
      [
        'activities_local', 'activity_points', 'live_share_queue', 'offline_regions', 'outbox',
        'pois_cache', 'saved_plans', 'saved_trails', 'schema_migrations', 'settings', 'signal_samples',
      ].sort(),
    );
    expect(currentVersion(driverOf(sqlite))).toBe(MIGRATIONS.length);
    expect(sqlite.prepare('SELECT applied_at FROM schema_migrations').get()).toEqual({ applied_at: 1000 });
  });

  it('is idempotent: a second run applies nothing', () => {
    const { sqlite } = createTestDatabase();
    expect(migrate(driverOf(sqlite))).toEqual([]);
  });

  it('upgrades an older database, keeping its data', () => {
    const [v1] = MIGRATIONS as [Migration];
    const v2: Migration = {
      version: 2,
      name: 'add_note',
      sql: 'ALTER TABLE saved_plans ADD COLUMN note TEXT;',
    };
    const sqlite = new Database(':memory:');
    migrate(driverOf(sqlite), [v1]);
    sqlite.prepare("INSERT INTO saved_plans (plan_id, json) VALUES ('p', '{}')").run();

    expect(migrate(driverOf(sqlite), [v1, v2])).toEqual([2]);
    expect(sqlite.prepare('SELECT plan_id, note FROM saved_plans').get()).toEqual({ plan_id: 'p', note: null });
    expect(currentVersion(driverOf(sqlite))).toBe(2);
  });

  it('rolls back a failing migration and keeps the previous version', () => {
    const [v1] = MIGRATIONS as [Migration];
    const bad: Migration = {
      version: 2,
      name: 'bad',
      sql: 'CREATE TABLE half (id INTEGER); SELECT * FROM does_not_exist;',
    };
    const sqlite = new Database(':memory:');
    migrate(driverOf(sqlite), [v1]);
    expect(() => migrate(driverOf(sqlite), [v1, bad])).toThrow();
    expect(currentVersion(driverOf(sqlite))).toBe(1);
    expect(tableNames(sqlite)).not.toContain('half');
  });

  it('rejects duplicate or invalid versions', () => {
    const sqlite = new Database(':memory:');
    const m = (version: number): Migration => ({ version, name: 'x', sql: 'SELECT 1;' });
    expect(() => migrate(driverOf(sqlite), [m(1), m(1)])).toThrow(/Duplicate/);
    expect(() => migrate(driverOf(sqlite), [m(0)])).toThrow(/Invalid/);
  });

  it('shipped migrations have unique, consecutive versions starting at 1', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
  });
});
