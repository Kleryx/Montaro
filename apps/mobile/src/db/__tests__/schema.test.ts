/** @jest-environment node */
import { getTableColumns, getTableName } from 'drizzle-orm';

import { tables } from '../schema';
import { createTestDatabase } from '../test-utils';

describe('schema', () => {
  it('SQL columns match the Drizzle definitions for every table', () => {
    const { sqlite } = createTestDatabase();
    for (const table of Object.values(tables)) {
      const name = getTableName(table);
      const sqlCols = (sqlite.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[])
        .map((c) => c.name)
        .sort();
      const ormCols = Object.values(getTableColumns(table))
        .map((c) => c.name)
        .sort();
      expect(sqlCols).toEqual(ormCols);
    }
  });

  it('inserts and reads back a row in every table', () => {
    const { db } = createTestDatabase();
    const t = tables;
    db.insert(t.savedTrails).values({ trailId: 't1', slug: 's', summaryJson: '{}', savedAt: 1 }).run();
    db.insert(t.savedPlans).values({ planId: 'p1', json: '{}' }).run();
    db.insert(t.poisCache).values({ id: 'poi1', trailId: 't1', json: '{}', cachedAt: 1 }).run();
    db.insert(t.offlineRegions)
      .values({ id: 'r1', name: 'R', bboxJson: '[]', minZoom: 5, maxZoom: 14, createdAt: 1, updatedAt: 1 })
      .run();
    db.insert(t.activitiesLocal).values({ clientId: 'a1', type: 'hike', startedAt: 1 }).run();
    db.insert(t.activityPoints).values({ clientId: 'a1', seq: 0, lon: 25, lat: 45, t: 1 }).run();
    db.insert(t.outbox).values({ kind: 'k', method: 'POST', path: '/x', createdAt: 1 }).run();
    db.insert(t.liveShareQueue).values({ shareId: 's1', lon: 25, lat: 45, recordedAt: 1 }).run();
    db.insert(t.signalSamples).values({ lon: 25, lat: 45, recordedAt: 1 }).run();
    db.insert(t.settings).values({ key: 'lang', valueJson: '"ro"' }).run();

    for (const table of Object.values(t)) expect(db.select().from(table).all()).toHaveLength(1);

    // Defaults: nothing is shared or offline unless asked.
    expect(db.select().from(t.activitiesLocal).get()).toMatchObject({
      status: 'recording',
      visibility: 'private',
    });
    expect(db.select().from(t.savedTrails).get()).toMatchObject({
      offlineStatus: 'none',
      offlinePackNamesJson: '[]',
    });
    expect(db.select().from(t.outbox).get()).toMatchObject({ attempts: 0, status: 'pending' });
    expect(db.select().from(t.signalSamples).get()?.uploaded).toBe(false);
  });

  it('rejects values outside the status enums', () => {
    const { sqlite } = createTestDatabase();
    expect(() =>
      sqlite
        .prepare("INSERT INTO activities_local (client_id, type, started_at, status) VALUES ('a','hike',1,'bogus')")
        .run(),
    ).toThrow();
  });

  it('outbox dedupe_key is unique, but many rows may have none', () => {
    const { db } = createTestDatabase();
    const row = { kind: 'k', method: 'POST', path: '/x', createdAt: 1 };
    db.insert(tables.outbox).values({ ...row, dedupeKey: 'same' }).run();
    expect(() => db.insert(tables.outbox).values({ ...row, dedupeKey: 'same' }).run()).toThrow(/UNIQUE/);
    db.insert(tables.outbox).values(row).run();
    db.insert(tables.outbox).values(row).run();
    expect(db.select().from(tables.outbox).all()).toHaveLength(3);
  });

  it('has the (client_id, seq) index on activity_points', () => {
    const { sqlite } = createTestDatabase();
    const cols = sqlite.prepare("PRAGMA index_info('ix_activity_points_client_seq')").all() as { name: string }[];
    expect(cols.map((c) => c.name)).toEqual(['client_id', 'seq']);
  });

  it('stores no tokens or secrets columns', () => {
    const { sqlite } = createTestDatabase();
    const names = (
      sqlite.prepare("SELECT name FROM pragma_table_info('settings')").all() as { name: string }[]
    ).map((c) => c.name);
    expect(names).toEqual(['key', 'value_json']);
  });
});
