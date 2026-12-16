/**
 * Empties the send queue: one operation at a time, oldest first within each kind.
 * It runs when the connection comes back, when the app comes to the foreground, in the
 * background task and, while the app is open, when the next retry is due.
 */
import NetInfo from '@react-native-community/netinfo';

import { isOffline } from '@/lib/network';

import type { Outbox } from './outbox';
import { classify, parseRetryAfter } from './retry';
import { errorMessage, sendWithFetch, type Send } from './transport';

/** The shortest wait before the timer runs the queue again. */
export const MIN_WAKE_MS = 5_000;

export interface ProcessorOptions {
  send?: Send;
  isOnline?: () => Promise<boolean>;
  now?: () => number;
}

export interface RunResult {
  sent: number;
  /** Why the run stopped early, if it did. */
  stopped: 'offline' | 'unauthorized' | null;
}

export async function netInfoOnline(): Promise<boolean> {
  return !isOffline(await NetInfo.fetch());
}

export class Processor {
  private readonly outbox: Outbox;
  private readonly send: Send;
  private readonly isOnline: () => Promise<boolean>;
  private readonly now: () => number;
  private running: Promise<RunResult> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wakeEnabled = false;

  constructor(outbox: Outbox, options: ProcessorOptions = {}) {
    this.outbox = outbox;
    this.send = options.send ?? sendWithFetch;
    this.isOnline = options.isOnline ?? netInfoOnline;
    this.now = options.now ?? Date.now;
  }

  /** Runs the queue; a call made while a run is going on makes that run go once more. */
  run(): Promise<RunResult> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      let total: RunResult = { sent: 0, stopped: null };
      try {
        do {
          this.again = false;
          const result = await this.runOnce();
          total = { sent: total.sent + result.sent, stopped: result.stopped };
        } while (this.again && total.stopped === null);
      } finally {
        this.running = null;
        // Offline, the next run comes from the connection trigger, not from the timer: a retry
        // already due made the timer fire at once, again and again, and kept the JS thread busy
        // until Android reported "app not responding" (#1315).
        if (total.stopped === 'offline') this.clearTimer();
        else this.scheduleWake();
      }
      return total;
    })();
    return this.running;
  }

  /** The user signed in again: the queue starts moving. */
  resumeAfterLogin(): Promise<RunResult> {
    this.outbox.setPausedForAuth(false);
    return this.run();
  }

  /** While enabled, the processor wakes itself when the next retry is due. */
  enableWakeTimer(enabled: boolean): void {
    this.wakeEnabled = enabled;
    if (enabled) this.scheduleWake();
    else this.clearTimer();
  }

  private async runOnce(): Promise<RunResult> {
    let sent = 0;
    if (this.outbox.isPausedForAuth()) return { sent, stopped: 'unauthorized' };
    if (!(await this.isOnline())) return { sent, stopped: 'offline' };

    for (;;) {
      const batch = this.outbox.ready();
      if (batch.length === 0) return { sent, stopped: null };
      for (const op of batch) {
        this.outbox.begin(op.id);
        let outcome;
        try {
          const response = await this.send(op);
          const text = response.status >= 300 ? await response.text() : '';
          outcome = classify(
            response.status,
            errorMessage(response.status, text),
            parseRetryAfter(response.headers.get('retry-after'), this.now()),
          );
        } catch {
          outcome = { type: 'offline' as const };
        } finally {
          this.outbox.end();
        }

        switch (outcome.type) {
          case 'sent':
            this.outbox.markSent(op.id);
            sent += 1;
            break;
          case 'offline':
            return { sent, stopped: 'offline' };
          case 'unauthorized':
            this.outbox.setPausedForAuth(true);
            return { sent, stopped: 'unauthorized' };
          case 'retry':
            this.outbox.markRetry(op.id, outcome.message, outcome.delayMs);
            break;
          case 'error':
            this.outbox.markError(op.id, outcome.message);
            break;
        }
      }
    }
  }

  private scheduleWake(): void {
    this.clearTimer();
    if (!this.wakeEnabled || this.outbox.isPausedForAuth()) return;
    const wakeAt = this.outbox.nextWakeAt();
    if (wakeAt === null) return;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        void this.run();
      },
      // Never sooner than MIN_WAKE_MS: a retry time in the past must not turn into a busy loop.
      Math.max(MIN_WAKE_MS, wakeAt - this.now()),
    );
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
