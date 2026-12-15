/** Sends the positions of one live share: every 11 s, just past the API window of 10 s (5 min in battery saver), offline ones on return. */
import { ApiError } from '@/lib/api';

import { MAX_POSITIONS_PER_REQUEST, type LiveShareApi } from './api';
import { QUEUE_RETENTION_MS, type PositionQueue } from './queue';

export const SEND_INTERVAL_MS = 11_000;
export const SEND_INTERVAL_BATTERY_SAVER_MS = 300_000;

export function sendIntervalMs(batterySaver: boolean): number {
  return batterySaver ? SEND_INTERVAL_BATTERY_SAVER_MS : SEND_INTERVAL_MS;
}

/** What the sender needs from a location sample (`LocationSample` fits). */
export interface SenderSample {
  lon: number;
  lat: number;
  /** Unix time in milliseconds. */
  t: number;
  accuracy: number | null;
}

export type SenderError = 'network' | 'send_failed';

export interface SenderDeps {
  api: Pick<LiveShareApi, 'sendPositions'>;
  queue: PositionQueue;
  now(): number;
  /** The server answered `410 share_ended`: stop sending. */
  onEnded(): void;
  /** `null` after a successful send. */
  onError(error: SenderError | null): void;
}

export class PositionSender {
  private lastAcceptedAt: number | null = null;
  private flushing = false;
  private stopped = false;

  constructor(
    private readonly shareId: string,
    private readonly intervalMs: number,
    private readonly deps: SenderDeps,
  ) {}

  /** Takes a batch from the location service; at most one position per interval is kept. */
  push(samples: readonly SenderSample[]): void {
    if (this.stopped) return;
    const now = this.deps.now();
    if (this.lastAcceptedAt !== null && now - this.lastAcceptedAt < this.intervalMs) return;
    // A position without a known accuracy cannot be sent: the API requires `accuracy_m`.
    const sample = [...samples].reverse().find((s) => s.accuracy !== null);
    if (!sample || sample.accuracy === null) return;
    this.lastAcceptedAt = now;
    this.deps.queue.prune(now - QUEUE_RETENTION_MS);
    this.deps.queue.add(
      this.shareId,
      {
        lon: sample.lon,
        lat: sample.lat,
        accuracy_m: Math.max(0, sample.accuracy),
        recorded_at: new Date(sample.t).toISOString(),
        // The battery level is not read yet: it is sent as unknown.
        battery_pct: null,
      },
      sample.t,
    );
    void this.flush();
  }

  /** Sends what is waiting, 100 positions per request, oldest first. */
  async flush(): Promise<void> {
    if (this.flushing || this.stopped) return;
    this.flushing = true;
    try {
      for (;;) {
        this.deps.queue.prune(this.deps.now() - QUEUE_RETENTION_MS);
        const batch = this.deps.queue.take(this.shareId, MAX_POSITIONS_PER_REQUEST);
        if (batch.length === 0) return;
        try {
          await this.deps.api.sendPositions(
            this.shareId,
            batch.map((item) => item.position),
          );
        } catch (error) {
          if (error instanceof ApiError && error.status === 410) {
            this.stop();
            this.deps.queue.clear(this.shareId);
            this.deps.onEnded();
            return;
          }
          this.deps.onError(error instanceof ApiError && error.code === 'network_error' ? 'network' : 'send_failed');
          return;
        }
        this.deps.queue.remove(batch.map((item) => item.rowId));
        this.deps.onError(null);
      }
    } finally {
      this.flushing = false;
    }
  }

  stop(): void {
    this.stopped = true;
  }
}
