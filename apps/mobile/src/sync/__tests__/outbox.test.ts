import { drizzle } from 'drizzle-orm/better-sqlite3';

import * as schema from '@/db/schema';
import { createTestDatabase } from '@/db/test-utils';

import { ACTIVITY_KIND, Outbox, OutboxValidationError } from '../outbox';
import { MAX_ATTEMPTS, RETRY_DELAYS_MS, parseRetryAfter, retryDelay } from '../retry';

function setup(start = 1_000_000) {
  let now = start;
  const { sqlite, db } = createTestDatabase();
  const outbox = new Outbox(db, { now: () => now });
  return {
    outbox,
    sqlite,
    advance: (ms: number) => {
      now += ms;
    },
    rows: () =>
      sqlite
        .prepare('SELECT id, kind, path, body_json, dedupe_key FROM outbox ORDER BY id')
        .all() as {
        id: number;
        kind: string;
        path: string;
        body_json: string | null;
        dedupe_key: string | null;
      }[],
  };
}

describe('enqueue', () => {
  it('writes the operation to the outbox table', () => {
    const { outbox, rows } = setup();
    const id = outbox.enqueue({
      kind: 'saved_trail',
      method: 'PUT',
      path: '/api/v1/me/saved/t1',
      body: { a: 1 },
    });
    expect(rows()).toEqual([
      {
        id,
        kind: 'saved_trail',
        path: '/api/v1/me/saved/t1',
        body_json: '{"a":1}',
        dedupe_key: null,
      },
    ]);
    expect(outbox.status()).toEqual({ pending: 1, errors: [], pausedForAuth: false });
  });

  it('never queues an activity without client_id', () => {
    const { outbox, rows } = setup();
    expect(() =>
      outbox.enqueue({
        kind: ACTIVITY_KIND,
        method: 'POST',
        path: '/api/v1/activities',
        body: { name: 'x' },
      }),
    ).toThrow(OutboxValidationError);
    expect(() =>
      outbox.enqueue({
        kind: ACTIVITY_KIND,
        method: 'POST',
        path: '/api/v1/activities',
        body: { client_id: '' },
      }),
    ).toThrow(OutboxValidationError);
    expect(rows()).toHaveLength(0);
    outbox.enqueue({
      kind: ACTIVITY_KIND,
      method: 'POST',
      path: '/api/v1/activities',
      body: { client_id: 'c1' },
    });
    expect(rows()).toHaveLength(1);
  });

  it('rejects a path that is not an API path', () => {
    const { outbox } = setup();
    expect(() => outbox.enqueue({ kind: 'k', method: 'POST', path: 'https://x.test/a' })).toThrow(
      OutboxValidationError,
    );
  });
});

describe('dedupeKey', () => {
  it('replaces the old operation that has not started', () => {
    const { outbox, rows } = setup();
    outbox.enqueue({
      kind: 'saved_trail',
      method: 'PUT',
      path: '/api/v1/me/saved/t1',
      dedupeKey: 'save:t1',
    });
    outbox.enqueue({ kind: 'saved_trail', method: 'PUT', path: '/api/v1/me/saved/t2' });
    outbox.enqueue({
      kind: 'saved_trail',
      method: 'DELETE',
      path: '/api/v1/me/saved/t1',
      dedupeKey: 'save:t1',
    });
    expect(rows().map((r) => [r.path, r.dedupe_key])).toEqual([
      ['/api/v1/me/saved/t2', null],
      ['/api/v1/me/saved/t1', 'save:t1'],
    ]);
    expect(outbox.status().pending).toBe(2);
  });

  it('keeps an operation that is being sent and queues the new one after it', () => {
    const { outbox, rows } = setup();
    const first = outbox.enqueue({ kind: 'k', method: 'PUT', path: '/a', body: 1, dedupeKey: 'x' });
    outbox.begin(first);
    outbox.enqueue({ kind: 'k', method: 'PUT', path: '/a', body: 2, dedupeKey: 'x' });
    outbox.end();
    expect(rows().map((r) => [r.body_json, r.dedupe_key])).toEqual([
      ['1', null],
      ['2', 'x'],
    ]);
  });

  it('keeps an operation already tried once', () => {
    const { outbox, rows } = setup();
    const first = outbox.enqueue({ kind: 'k', method: 'PUT', path: '/a', body: 1, dedupeKey: 'x' });
    outbox.markRetry(first, 'boom', null);
    outbox.enqueue({ kind: 'k', method: 'PUT', path: '/a', body: 2, dedupeKey: 'x' });
    expect(rows().map((r) => r.body_json)).toEqual(['1', '2']);
  });
});

describe('order', () => {
  it('gives the oldest pending operation of every kind', () => {
    const { outbox } = setup();
    const a1 = outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    const b1 = outbox.enqueue({ kind: 'b', method: 'POST', path: '/b/1' });
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/2' });
    expect(outbox.heads().map((op) => op.id)).toEqual([a1, b1]);
  });

  it('a head waiting for its retry holds back the rest of its kind', () => {
    const { outbox, advance } = setup();
    const a1 = outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/2' });
    const b1 = outbox.enqueue({ kind: 'b', method: 'POST', path: '/b/1' });
    outbox.markRetry(a1, 'later', null);
    expect(outbox.ready().map((op) => op.id)).toEqual([b1]);
    expect(outbox.nextWakeAt()).toBe(1_000_000 + RETRY_DELAYS_MS[0]);
    advance(RETRY_DELAYS_MS[0]);
    expect(outbox.ready().map((op) => op.id)).toEqual([a1, b1]);
  });
});

describe('errors', () => {
  it('becomes an error after the last attempt', () => {
    const { outbox } = setup();
    const id = outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    for (let i = 0; i < MAX_ATTEMPTS - 1; i += 1) outbox.markRetry(id, 'server down', null);
    expect(outbox.status().pending).toBe(1);
    outbox.markRetry(id, 'server down', null);
    expect(outbox.status()).toMatchObject({ pending: 0, errors: [{ id, message: 'server down' }] });
  });

  it('retry puts it back in line; discard removes it', () => {
    const { outbox, rows } = setup();
    const one = outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    const two = outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/2' });
    outbox.markError(one, 'Invalid');
    outbox.markError(two, 'Invalid');
    expect(outbox.status().errors.map((e) => e.id)).toEqual([one, two]);

    outbox.retry(one);
    expect(outbox.status()).toMatchObject({ pending: 1, errors: [{ id: two }] });
    expect(outbox.ready().map((op) => op.id)).toEqual([one]);

    outbox.discard(two);
    expect(rows().map((r) => r.id)).toEqual([one]);
  });

  it('discard never drops a pending operation', () => {
    const { outbox } = setup();
    const id = outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    outbox.discard(id);
    expect(outbox.status().pending).toBe(1);
  });
});

describe('auth pause', () => {
  it('is kept in the settings table', () => {
    const { outbox, sqlite } = setup();
    outbox.setPausedForAuth(true);
    expect(new Outbox(createTestDatabaseFrom(sqlite)).isPausedForAuth()).toBe(true);
    outbox.setPausedForAuth(false);
    expect(outbox.status().pausedForAuth).toBe(false);
  });
});

describe('status listeners', () => {
  it('are told about every change', () => {
    const { outbox } = setup();
    const listener = jest.fn();
    const stop = outbox.subscribe(listener);
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/b' });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('retry policy', () => {
  it('waits 30 s, 2 min, 10 min, 1 h, then 6 h', () => {
    expect([1, 2, 3, 4, 5, 6, 19].map(retryDelay)).toEqual([
      30_000, 120_000, 600_000, 3_600_000, 21_600_000, 21_600_000, 21_600_000,
    ]);
  });

  it('reads Retry-After as seconds or a date', () => {
    const now = Date.parse('2026-12-07T10:00:00Z');
    expect(parseRetryAfter('120', now)).toBe(120_000);
    expect(parseRetryAfter('Mon, 07 Dec 2026 10:01:00 GMT', now)).toBe(60_000);
    expect(parseRetryAfter('soon', now)).toBeNull();
    expect(parseRetryAfter(null, now)).toBeNull();
  });
});

function createTestDatabaseFrom(sqlite: ReturnType<typeof createTestDatabase>['sqlite']) {
  return drizzle(sqlite, { schema });
}
