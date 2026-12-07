/**
 * The send queue (`outbox` table): writes made on the device wait here until the server
 * accepts them. Operations of the same `kind` leave strictly in the order they were queued.
 */
import { and, asc, eq, sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type { HttpMethod } from '@/lib/api';
import * as schema from '@/db/schema';

import { MAX_ATTEMPTS, retryDelay } from './retry';

const { outbox, settings } = schema;

/** Both the app database (expo-sqlite) and the test one (better-sqlite3) are synchronous. */
export type SyncDatabase = BaseSQLiteDatabase<'sync', unknown, typeof schema>;

/** Activities are always sent with their `client_id`, so the server can drop a repeat. */
export const ACTIVITY_KIND = 'activity';

/** Settings key: set after a 401, cleared when the user signs in again. */
export const AUTH_PAUSE_KEY = 'sync.paused_for_auth';

export interface EnqueueInput {
  kind: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
  /** A later operation with the same key replaces an earlier one that has not started yet. */
  dedupeKey?: string | null;
}

export interface OutboxOperation {
  id: number;
  kind: string;
  method: HttpMethod;
  path: string;
  body: unknown;
  attempts: number;
  nextAttemptAt: number | null;
}

export interface OutboxErrorItem {
  id: number;
  kind: string;
  method: HttpMethod;
  path: string;
  message: string;
  createdAt: number;
}

export interface OutboxStatus {
  pending: number;
  errors: OutboxErrorItem[];
  pausedForAuth: boolean;
}

export class OutboxValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OutboxValidationError';
  }
}

type Row = typeof outbox.$inferSelect;

function toOperation(row: Row): OutboxOperation {
  return {
    id: row.id,
    kind: row.kind,
    method: row.method as HttpMethod,
    path: row.path,
    body: row.bodyJson === null ? undefined : (JSON.parse(row.bodyJson) as unknown),
    attempts: row.attempts,
    nextAttemptAt: row.nextAttemptAt,
  };
}

function hasClientId(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const value = (body as Record<string, unknown>).client_id;
  return typeof value === 'string' && value.length > 0;
}

export interface OutboxOptions {
  now?: () => number;
}

export class Outbox {
  private readonly db: SyncDatabase;
  private readonly now: () => number;
  private readonly listeners = new Set<() => void>();
  private snapshot: OutboxStatus | null = null;
  /** The operation the processor is sending right now; it can no longer be replaced. */
  private inFlight: number | null = null;

  constructor(db: SyncDatabase, options: OutboxOptions = {}) {
    this.db = db;
    this.now = options.now ?? Date.now;
  }

  /** Queues an operation; returns its id. */
  enqueue(input: EnqueueInput): number {
    if (input.kind.trim() === '') throw new OutboxValidationError('kind is required');
    if (!input.path.startsWith('/')) throw new OutboxValidationError('path must start with /');
    if (input.kind === ACTIVITY_KIND && !hasClientId(input.body)) {
      throw new OutboxValidationError('an activity is never sent without client_id');
    }
    const dedupeKey = input.dedupeKey ?? null;
    const id = this.db.transaction((tx) => {
      if (dedupeKey !== null) {
        const old = tx.select().from(outbox).where(eq(outbox.dedupeKey, dedupeKey)).get();
        if (old) {
          const notStarted =
            old.status === 'pending' && old.attempts === 0 && old.id !== this.inFlight;
          if (notStarted) {
            tx.delete(outbox).where(eq(outbox.id, old.id)).run();
          } else {
            // Already on its way (or failed): it stays as it is and the new one goes after it.
            tx.update(outbox).set({ dedupeKey: null }).where(eq(outbox.id, old.id)).run();
          }
        }
      }
      const inserted = tx
        .insert(outbox)
        .values({
          kind: input.kind,
          method: input.method,
          path: input.path,
          bodyJson: input.body === undefined ? null : JSON.stringify(input.body),
          dedupeKey,
          createdAt: this.now(),
          attempts: 0,
          nextAttemptAt: null,
          lastError: null,
          status: 'pending',
        })
        .returning({ id: outbox.id })
        .get();
      return inserted.id;
    });
    this.changed();
    return id;
  }

  /**
   * The first pending operation of every kind (FIFO per kind). A head that waits for its
   * retry time holds back the rest of its kind, so operations of one kind are never reordered.
   */
  heads(): OutboxOperation[] {
    const rows = this.db
      .select()
      .from(outbox)
      .where(eq(outbox.status, 'pending'))
      .orderBy(asc(outbox.id))
      .all();
    const seen = new Set<string>();
    const heads: OutboxOperation[] = [];
    for (const row of rows) {
      if (seen.has(row.kind)) continue;
      seen.add(row.kind);
      heads.push(toOperation(row));
    }
    return heads;
  }

  /** Heads whose time has come. */
  ready(): OutboxOperation[] {
    const now = this.now();
    return this.heads().filter((op) => op.nextAttemptAt === null || op.nextAttemptAt <= now);
  }

  /** The earliest time a waiting head may be tried again (`null` when nothing waits). */
  nextWakeAt(): number | null {
    const times = this.heads()
      .map((op) => op.nextAttemptAt)
      .filter((time): time is number => time !== null);
    return times.length === 0 ? null : Math.min(...times);
  }

  begin(id: number): void {
    this.inFlight = id;
  }

  end(): void {
    this.inFlight = null;
  }

  markSent(id: number): void {
    this.db.delete(outbox).where(eq(outbox.id, id)).run();
    this.changed();
  }

  /** Counts a failed attempt; after `MAX_ATTEMPTS` the operation becomes an error. */
  markRetry(id: number, message: string, delayMs: number | null): void {
    const row = this.db.select().from(outbox).where(eq(outbox.id, id)).get();
    if (!row) return;
    const attempts = row.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      this.db
        .update(outbox)
        .set({ attempts, status: 'error', nextAttemptAt: null, lastError: message })
        .where(eq(outbox.id, id))
        .run();
    } else {
      const delay = delayMs ?? retryDelay(attempts);
      this.db
        .update(outbox)
        .set({ attempts, nextAttemptAt: this.now() + delay, lastError: message })
        .where(eq(outbox.id, id))
        .run();
    }
    this.changed();
  }

  markError(id: number, message: string): void {
    this.db
      .update(outbox)
      .set({
        attempts: sql`${outbox.attempts} + 1`,
        status: 'error',
        nextAttemptAt: null,
        lastError: message,
      })
      .where(eq(outbox.id, id))
      .run();
    this.changed();
  }

  /** „Reîncearcă”: the failed operation goes back in line, in its original place. */
  retry(id: number): void {
    this.db
      .update(outbox)
      .set({ status: 'pending', attempts: 0, nextAttemptAt: null, lastError: null })
      .where(and(eq(outbox.id, id), eq(outbox.status, 'error')))
      .run();
    this.changed();
  }

  /** „Renunță”: the failed operation is dropped. */
  discard(id: number): void {
    this.db
      .delete(outbox)
      .where(and(eq(outbox.id, id), eq(outbox.status, 'error')))
      .run();
    this.changed();
  }

  isPausedForAuth(): boolean {
    const row = this.db.select().from(settings).where(eq(settings.key, AUTH_PAUSE_KEY)).get();
    return row !== undefined && (JSON.parse(row.valueJson) as unknown) === true;
  }

  setPausedForAuth(paused: boolean): void {
    if (paused) {
      this.db
        .insert(settings)
        .values({ key: AUTH_PAUSE_KEY, valueJson: 'true' })
        .onConflictDoUpdate({ target: settings.key, set: { valueJson: 'true' } })
        .run();
    } else {
      this.db.delete(settings).where(eq(settings.key, AUTH_PAUSE_KEY)).run();
    }
    this.changed();
  }

  status(): OutboxStatus {
    if (this.snapshot) return this.snapshot;
    const pendingRow = this.db
      .select({ count: sql<number>`count(*)` })
      .from(outbox)
      .where(eq(outbox.status, 'pending'))
      .get();
    const errors = this.db
      .select()
      .from(outbox)
      .where(eq(outbox.status, 'error'))
      .orderBy(asc(outbox.id))
      .all()
      .map((row): OutboxErrorItem => ({
        id: row.id,
        kind: row.kind,
        method: row.method as HttpMethod,
        path: row.path,
        message: row.lastError ?? '',
        createdAt: row.createdAt,
      }));
    this.snapshot = {
      pending: Number(pendingRow?.count ?? 0),
      errors,
      pausedForAuth: this.isPausedForAuth(),
    };
    return this.snapshot;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    this.snapshot = null;
    for (const listener of this.listeners) listener();
  }
}
