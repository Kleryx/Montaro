/** @jest-environment node */
import { RAW_POINTS_RETENTION_DAYS, cleanup } from '../cleanup';
import { activitiesLocal, activityPoints } from '../schema';
import { createTestDatabase } from '../test-utils';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 8, 12);

function seed(
  db: ReturnType<typeof createTestDatabase>['db'],
  clientId: string,
  status: 'synced' | 'queued' | 'error' | 'finished',
  finishedDaysAgo: number | null,
) {
  db.insert(activitiesLocal)
    .values({
      clientId,
      type: 'hike',
      startedAt: NOW - 40 * DAY,
      finishedAt: finishedDaysAgo === null ? null : NOW - finishedDaysAgo * DAY,
      status,
    })
    .run();
  for (let seq = 0; seq < 3; seq++) {
    db.insert(activityPoints).values({ clientId, seq, lon: 25, lat: 45, t: seq }).run();
  }
}

const pointsOf = (db: ReturnType<typeof createTestDatabase>['db'], id: string) =>
  db.select().from(activityPoints).all().filter((p) => p.clientId === id).length;

describe('cleanup', () => {
  it('uses a 30 day retention', () => {
    expect(RAW_POINTS_RETENTION_DAYS).toBe(30);
  });

  it('deletes points only of synced activities older than 30 days', () => {
    const { db } = createTestDatabase();
    seed(db, 'old-synced', 'synced', 31);
    seed(db, 'recent-synced', 'synced', 29);
    seed(db, 'old-queued', 'queued', 60);
    seed(db, 'old-error', 'error', 60);
    seed(db, 'old-finished', 'finished', 60);
    seed(db, 'synced-no-finish', 'synced', null);

    expect(cleanup(db, NOW)).toBe(1);

    expect(pointsOf(db, 'old-synced')).toBe(0);
    for (const id of ['recent-synced', 'old-queued', 'old-error', 'old-finished', 'synced-no-finish']) {
      expect(pointsOf(db, id)).toBe(3);
    }
  });

  it('keeps the activity rows themselves', () => {
    const { db } = createTestDatabase();
    seed(db, 'old-synced', 'synced', 45);
    cleanup(db, NOW);
    expect(db.select().from(activitiesLocal).all()).toHaveLength(1);
  });

  it('does nothing and returns 0 when there is nothing to clean', () => {
    const { db } = createTestDatabase();
    seed(db, 'recent', 'synced', 1);
    expect(cleanup(db, NOW)).toBe(0);
    expect(pointsOf(db, 'recent')).toBe(3);
  });
});
