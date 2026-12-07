import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

import { createTestDatabase } from '@/db/test-utils';

import { Outbox, type OutboxOperation } from '../outbox';
import { Processor } from '../processor';
import { MAX_ATTEMPTS } from '../retry';
import type { SendResponse } from '../transport';
import { registerBackgroundSync, startSync } from '../triggers';

type Listener = (state: NetInfoState) => void;

/** A NetInfo that the test switches on and off. */
function fakeNetwork(online: boolean) {
  let state = { isConnected: online, isInternetReachable: online } as NetInfoState;
  const listeners = new Set<Listener>();
  jest.mocked(NetInfo.fetch).mockImplementation(async () => state);
  jest.mocked(NetInfo.addEventListener).mockImplementation((listener: Listener) => {
    listeners.add(listener);
    listener(state);
    return () => listeners.delete(listener);
  });
  return {
    set(next: boolean) {
      state = { isConnected: next, isInternetReachable: next } as NetInfoState;
      for (const listener of listeners) listener(state);
    },
  };
}

function response(
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {},
): SendResponse {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    status,
    headers: { get: (name) => lower[name.toLowerCase()] ?? null },
    text: async () => JSON.stringify(body),
  };
}

const apiError = (code: string, message: string) => ({ error: { code, message, details: {} } });

/** Answers from a script, then 200; records what was sent. */
function fakeServer(
  script: (op: OutboxOperation, call: number) => SendResponse | 'offline' | undefined = () =>
    undefined,
) {
  const calls: { path: string; at: number; body: unknown }[] = [];
  const send = jest.fn(async (op: OutboxOperation) => {
    calls.push({ path: op.path, at: Date.now(), body: op.body });
    const answer = script(op, calls.length);
    if (answer === 'offline') throw new TypeError('Network request failed');
    return answer ?? response(200);
  });
  return { send, calls, paths: () => calls.map((c) => c.path) };
}

const T0 = Date.parse('2026-12-07T08:00:00Z');

beforeEach(() => {
  jest.useFakeTimers({ now: T0 });
});
afterEach(() => {
  jest.useRealTimers();
});

function setup(script?: Parameters<typeof fakeServer>[0]) {
  const { db } = createTestDatabase();
  const outbox = new Outbox(db);
  const server = fakeServer(script);
  const processor = new Processor(outbox, { send: server.send });
  return { outbox, processor, server };
}

describe('connection back', () => {
  it('sends the queued operations in order once the network returns', async () => {
    const net = fakeNetwork(false);
    const { outbox, processor, server } = setup();
    const stop = startSync(processor);
    outbox.enqueue({
      kind: 'activity',
      method: 'POST',
      path: '/api/v1/activities',
      body: { client_id: 'c1' },
    });
    outbox.enqueue({ kind: 'saved_trail', method: 'PUT', path: '/api/v1/me/saved/t1' });
    outbox.enqueue({
      kind: 'activity',
      method: 'POST',
      path: '/api/v1/activities/c1/finish',
      body: { client_id: 'c1' },
    });
    outbox.enqueue({ kind: 'saved_trail', method: 'DELETE', path: '/api/v1/me/saved/t2' });
    await processor.run();
    expect(server.send).not.toHaveBeenCalled();
    expect(outbox.status().pending).toBe(4);

    net.set(true);
    await jest.runOnlyPendingTimersAsync();
    await processor.run();

    expect(server.paths()).toEqual([
      '/api/v1/activities',
      '/api/v1/me/saved/t1',
      '/api/v1/activities/c1/finish',
      '/api/v1/me/saved/t2',
    ]);
    expect(
      server.calls.filter((c) => c.path.startsWith('/api/v1/activities')).map((c) => c.body),
    ).toEqual([{ client_id: 'c1' }, { client_id: 'c1' }]);
    expect(outbox.status().pending).toBe(0);
    stop();
  });

  it('stops when the request has no answer and keeps the operation untouched', async () => {
    fakeNetwork(true);
    const { outbox, processor, server } = setup(() => 'offline');
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/2' });
    expect(await processor.run()).toEqual({ sent: 0, stopped: 'offline' });
    expect(server.paths()).toEqual(['/a/1']);
    expect(outbox.heads()[0]).toMatchObject({ path: '/a/1', attempts: 0, nextAttemptAt: null });
  });

  it('runs when the app comes back to the foreground', async () => {
    fakeNetwork(true);
    const { outbox, processor, server } = setup();
    const { AppState } = jest.requireActual<typeof import('react-native')>('react-native');
    const handlers: ((state: string) => void)[] = [];
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      handlers.push(handler as (state: string) => void);
      return { remove: jest.fn() };
    });
    const stop = startSync(processor);
    await jest.runOnlyPendingTimersAsync();
    handlers.forEach((h) => h('background'));
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    handlers.forEach((h) => h('active'));
    await processor.run();
    expect(server.paths()).toEqual(['/a/1']);
    stop();
    spy.mockRestore();
  });
});

describe('retry schedule', () => {
  it('tries again after 30 s, 2 min, 10 min, 1 h, then every 6 h, and gives up after 20', async () => {
    fakeNetwork(true);
    const { outbox, processor, server } = setup(() =>
      response(503, apiError('unavailable', 'Down')),
    );
    processor.enableWakeTimer(true);
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/after' });
    await processor.run();
    for (let i = 0; i < MAX_ATTEMPTS + 2; i += 1)
      await jest.advanceTimersByTimeAsync(6 * 3_600_000);

    const gaps = server.calls
      .filter((c) => c.path === '/a')
      .map((c, i, all) => (i === 0 ? 0 : c.at - (all[i - 1]?.at ?? 0)));
    expect(gaps.slice(0, 7)).toEqual([
      0, 30_000, 120_000, 600_000, 3_600_000, 21_600_000, 21_600_000,
    ]);
    expect(gaps).toHaveLength(MAX_ATTEMPTS);
    expect(outbox.status().errors).toMatchObject([{ path: '/a', message: 'Down' }]);
    // The next operation of the same kind waited until the first one was settled.
    const firstAfter = server.calls.findIndex((c) => c.path === '/a/after');
    expect(firstAfter).toBe(MAX_ATTEMPTS);
    processor.enableWakeTimer(false);
  });

  it('does not send a later operation of the same kind while the first one waits', async () => {
    fakeNetwork(true);
    const { outbox, processor, server } = setup((op, call) =>
      call === 1 ? response(500) : undefined,
    );
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/2' });
    outbox.enqueue({ kind: 'b', method: 'POST', path: '/b/1' });
    await processor.run();
    expect(server.paths()).toEqual(['/a/1', '/b/1']);
    jest.setSystemTime(T0 + 30_000);
    await processor.run();
    expect(server.paths()).toEqual(['/a/1', '/b/1', '/a/1', '/a/2']);
  });

  it('treats 408 as a retry', async () => {
    fakeNetwork(true);
    const { outbox, processor } = setup((op, call) => (call === 1 ? response(408) : undefined));
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    await processor.run();
    expect(outbox.heads()[0]).toMatchObject({ attempts: 1, nextAttemptAt: T0 + 30_000 });
  });
});

describe('HTTP answers', () => {
  it('422 is an error at once, with the API message, and the queue goes on', async () => {
    fakeNetwork(true);
    const { outbox, processor, server } = setup((op) =>
      op.path === '/a/1'
        ? response(422, apiError('validation_error', 'Numele e prea lung.'))
        : undefined,
    );
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/2' });
    await processor.run();
    expect(server.paths()).toEqual(['/a/1', '/a/2']);
    expect(outbox.status()).toMatchObject({
      pending: 0,
      errors: [{ path: '/a/1', message: 'Numele e prea lung.' }],
    });
  });

  it('401 stops the queue until the user signs in', async () => {
    fakeNetwork(true);
    let signedIn = false;
    const { outbox, processor, server } = setup(() =>
      signedIn ? undefined : response(401, apiError('unauthorized', 'Sign in')),
    );
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a/1' });
    outbox.enqueue({ kind: 'b', method: 'POST', path: '/b/1' });
    expect(await processor.run()).toEqual({ sent: 0, stopped: 'unauthorized' });
    expect(server.paths()).toEqual(['/a/1']);
    expect(outbox.status()).toMatchObject({ pending: 2, errors: [], pausedForAuth: true });
    expect(outbox.heads()[0]).toMatchObject({ attempts: 0 });

    await processor.run();
    expect(server.paths()).toEqual(['/a/1']);

    signedIn = true;
    await processor.resumeAfterLogin();
    expect(server.paths()).toEqual(['/a/1', '/a/1', '/b/1']);
    expect(outbox.status()).toMatchObject({ pending: 0, pausedForAuth: false });
  });

  it('429 waits as long as Retry-After says', async () => {
    fakeNetwork(true);
    const { outbox, processor, server } = setup((op, call) =>
      call === 1
        ? response(429, apiError('rate_limited', 'Slow down'), { 'Retry-After': '90' })
        : undefined,
    );
    processor.enableWakeTimer(true);
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    await processor.run();
    expect(outbox.heads()[0]).toMatchObject({ nextAttemptAt: T0 + 90_000 });
    await jest.advanceTimersByTimeAsync(89_000);
    expect(server.calls).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(server.calls.map((c) => c.at - T0)).toEqual([0, 90_000]);
    expect(outbox.status().pending).toBe(0);
    processor.enableWakeTimer(false);
  });

  it('a non-JSON error still gets a message', async () => {
    fakeNetwork(true);
    const { outbox, processor } = setup(() => ({
      status: 400,
      headers: { get: () => null },
      text: async () => '<html>bad</html>',
    }));
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    await processor.run();
    expect(outbox.status().errors[0]?.message).toBe('Request failed (400).');
  });
});

describe('background task', () => {
  it('defines and registers a task that runs the queue', async () => {
    fakeNetwork(true);
    const { outbox, processor, server } = setup();
    const tasks = new Map<string, () => Promise<unknown>>();
    const registerTaskAsync = jest.fn(async () => undefined);
    await registerBackgroundSync(
      () => processor,
      { defineTask: (name, task) => void tasks.set(name, task) },
      { registerTaskAsync, BackgroundTaskResult: { Success: 1, Failed: 2 } },
    );
    expect(registerTaskAsync).toHaveBeenCalledWith('montaro-outbox-sync', { minimumInterval: 15 });
    outbox.enqueue({ kind: 'a', method: 'POST', path: '/a' });
    await expect(tasks.get('montaro-outbox-sync')?.()).resolves.toBe(1);
    expect(server.paths()).toEqual(['/a']);
  });
});
