/**
 * The signal collector. Nothing is stored or sent unless the user gave consent: every position
 * is checked against the stored consent before anything else happens, and turning collection off
 * stops it, deletes the local samples and tells the server.
 */
import { ApiError } from '@/lib/api';

import type { LocationSample } from '../location';
import type { SignalApi } from './api';
import { isSampleDue, networkTypeFrom, type SamplePosition } from './sampler';
import type { SignalStore } from './store';
import {
  FLUSH_INTERVAL_MS,
  MAX_BATCH_SIZE,
  type SignalErrorCode,
  type SignalSampleBody,
} from './types';

export interface NetworkSnapshot {
  type: string;
  isConnected: boolean | null;
  details?: unknown;
}

export interface SignalCollectorDeps {
  api: SignalApi;
  store: SignalStore;
  location: { subscribe(listener: (samples: LocationSample[]) => void): () => void };
  /** The current network state (NetInfo). */
  getNetwork(): Promise<NetworkSnapshot>;
  now(): number;
  /** Collection exists on Android only. */
  isAndroid: boolean;
}

export interface SignalSnapshot {
  enabled: boolean;
  busy: boolean;
  /** Samples waiting on the device. */
  pending: number;
  error: SignalErrorCode | null;
}

export function errorCodeOf(error: unknown): SignalErrorCode {
  if (error instanceof ApiError) {
    if (error.code === 'consent_required') return 'consent_required';
    if (error.code === 'network_error') return 'network_error';
    if (error.status === 401) return 'unauthorized';
  }
  return 'server_error';
}

export class SignalCollector {
  private readonly listeners = new Set<() => void>();
  private snapshot: SignalSnapshot;
  private off: (() => void) | null = null;
  private lastSample: SamplePosition | null = null;
  private lastFlushAt = 0;
  private flushing = false;
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly deps: SignalCollectorDeps) {
    this.snapshot = {
      enabled: deps.isAndroid && deps.store.isEnabled(),
      busy: false,
      pending: deps.isAndroid ? deps.store.count() : 0,
      error: null,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SignalSnapshot => this.snapshot;

  private set(patch: Partial<SignalSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  /** On app start: resume collecting if the user agreed, and finish a pending "off" message. */
  restore(): void {
    if (!this.deps.isAndroid) return;
    if (this.deps.store.isDisableUnsent()) {
      void this.sendDisable();
      return;
    }
    if (this.deps.store.isEnabled()) this.listen();
  }

  /** The user agreed. The server is told first: if it fails, nothing is turned on. */
  async enable(): Promise<void> {
    if (!this.deps.isAndroid) {
      this.set({ error: 'unsupported_platform' });
      return;
    }
    if (this.snapshot.busy || this.snapshot.enabled) return;
    this.set({ busy: true, error: null });
    try {
      await this.deps.api.setConsent(true);
    } catch (error) {
      this.set({ busy: false, error: errorCodeOf(error) });
      return;
    }
    this.deps.store.setDisableUnsent(false);
    this.deps.store.setEnabled(true);
    this.set({ busy: false, enabled: true });
    this.listen();
  }

  /** Stops collecting, deletes the local samples and tells the server. */
  async disable(): Promise<void> {
    if (this.snapshot.busy) return;
    this.set({ busy: true, error: null });
    this.stopListening();
    this.deps.store.setEnabled(false);
    this.deps.store.clear();
    this.deps.store.setDisableUnsent(true);
    this.lastSample = null;
    this.set({ enabled: false, pending: 0 });
    await this.sendDisable();
  }

  private async sendDisable(): Promise<void> {
    this.set({ busy: true });
    try {
      await this.deps.api.setConsent(false);
      this.deps.store.setDisableUnsent(false);
      this.set({ busy: false });
    } catch (error) {
      // Collection is already off here; the message is retried when the connection returns.
      this.set({ busy: false, error: errorCodeOf(error) });
    }
  }

  /** Called when the connection returns. */
  retry(): void {
    if (!this.deps.isAndroid) return;
    if (this.deps.store.isDisableUnsent()) void this.sendDisable();
    else if (this.deps.store.isEnabled()) void this.flush();
  }

  private listen(): void {
    if (this.off) return;
    this.off = this.deps.location.subscribe((samples) => this.onPositions(samples));
    void this.flush();
  }

  private stopListening(): void {
    this.off?.();
    this.off = null;
  }

  private onPositions(positions: LocationSample[]): void {
    // Positions are handled one at a time, in order, because the network state is read per sample.
    this.chain = this.chain.then(async () => {
      for (const position of positions) await this.handle(position);
    });
  }

  private async handle(position: LocationSample): Promise<void> {
    // The consent is checked for every position: without it nothing is stored.
    if (!this.deps.store.isEnabled()) return;
    const here: SamplePosition = { lon: position.lon, lat: position.lat, t: position.t };
    if (!isSampleDue(this.lastSample, here)) return;
    let networkType;
    try {
      networkType = networkTypeFrom(await this.deps.getNetwork());
    } catch {
      return;
    }
    if (networkType === null || !this.deps.store.isEnabled()) return;
    this.lastSample = here;
    const sample: SignalSampleBody = {
      lon: here.lon,
      lat: here.lat,
      recorded_at: new Date(here.t).toISOString(),
      network_type: networkType,
      // NetInfo gives neither a signal level nor the operator code; unknown stays null.
      signal_level: null,
      carrier_mcc_mnc: null,
    };
    this.deps.store.add(sample, here.t);
    const pending = this.deps.store.count();
    this.set({ pending });
    if (pending >= MAX_BATCH_SIZE || this.deps.now() - this.lastFlushAt >= FLUSH_INTERVAL_MS) {
      await this.flush();
    }
  }

  /** Sends the waiting samples in batches of at most 500; they stay on the device until accepted. */
  async flush(): Promise<void> {
    if (this.flushing || !this.deps.store.isEnabled()) return;
    this.flushing = true;
    this.lastFlushAt = this.deps.now();
    try {
      while (this.deps.store.isEnabled()) {
        const batch = this.deps.store.take(MAX_BATCH_SIZE);
        if (batch.length === 0) break;
        try {
          await this.deps.api.sendSamples(batch.map((item) => item.sample));
        } catch (error) {
          await this.onSendFailed(error);
          return;
        }
        if (!this.deps.store.isEnabled()) return;
        this.deps.store.remove(batch.map((item) => item.rowId));
        this.set({ pending: this.deps.store.count(), error: null });
      }
    } finally {
      this.flushing = false;
    }
  }

  private async onSendFailed(error: unknown): Promise<void> {
    const code = errorCodeOf(error);
    if (code === 'consent_required') {
      // The server has no consent: stop and delete what is on the device. The server needs no message.
      this.stopListening();
      this.deps.store.setEnabled(false);
      this.deps.store.clear();
      this.lastSample = null;
      this.set({ enabled: false, pending: 0, error: code });
      return;
    }
    // Offline is not an error to show: the samples wait for the connection.
    this.set({ error: code === 'network_error' ? null : code });
  }
}
