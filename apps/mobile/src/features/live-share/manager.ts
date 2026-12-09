/** The live share of this device: starts only with explicit consent, sends positions, stops on request or at expiry. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiError } from '@/lib/api';

import type { LocationProfile, LocationSample, ServiceNotification } from '../location';
import type { CreatedShare, LiveShareApi } from './api';
import type { PositionQueue } from './queue';
import { PositionSender, sendIntervalMs, type SenderError } from './sender';

export const DURATION_HOURS = [1, 3, 6, 12, 24] as const;
export const MAX_LABEL_LENGTH = 60;
const ACTIVE_KEY = 'montaro:live-share:active';
const MAX_TIMER_MS = 2_147_483_647;

export type LiveShareStatus = 'idle' | 'starting' | 'active' | 'ended';
export type EndReason = 'stopped' | 'expired' | 'server';
export type LiveShareErrorCode =
  | 'permission_denied'
  | 'create_failed'
  | 'location_failed'
  | 'stop_failed'
  | 'network'
  | 'send_failed';

export interface ActiveShare {
  id: string;
  shareUrl: string;
  expiresAt: number;
  label: string;
  batterySaver: boolean;
}

export interface LiveShareSnapshot {
  status: LiveShareStatus;
  share: ActiveShare | null;
  endReason: EndReason | null;
  error: LiveShareErrorCode | null;
}

export interface StartInput {
  durationMinutes: number;
  label: string;
  planId: string | null;
  /** True only when the user accepted the consent dialog for this start. */
  consented: boolean;
  notification: ServiceNotification;
}

export interface ManagerLocation {
  subscribe(listener: (samples: LocationSample[]) => void): () => void;
  subscribeErrors(listener: (error: Error) => void): () => void;
  isRunning(): Promise<boolean>;
  start(profile: LocationProfile, notification: ServiceNotification): Promise<void>;
  stop(): Promise<void>;
}

export interface ManagerDeps {
  api: LiveShareApi;
  queue: PositionQueue;
  location: ManagerLocation;
  /** `granted` when the device lets the app read the position in the background. */
  requestPermissions(): Promise<{ status: string }>;
  getBatterySaver(): Promise<boolean>;
  now(): number;
}

const INITIAL: LiveShareSnapshot = { status: 'idle', share: null, endReason: null, error: null };

export class LiveShareManager {
  private snapshot: LiveShareSnapshot = INITIAL;
  private readonly listeners = new Set<() => void>();
  private sender: PositionSender | null = null;
  private unsubscribes: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ownsLocation = false;

  constructor(private readonly deps: ManagerDeps) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): LiveShareSnapshot => this.snapshot;

  private set(patch: Partial<LiveShareSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  /** Starts a share. Without `consented` nothing happens: no request, no location. */
  async start(input: StartInput): Promise<void> {
    if (!input.consented) return;
    if (this.snapshot.status === 'starting' || this.snapshot.status === 'active') return;
    this.set({ status: 'starting', share: null, endReason: null, error: null });

    const permission = await this.deps.requestPermissions();
    if (permission.status !== 'granted') {
      this.set({ status: 'idle', error: 'permission_denied' });
      return;
    }

    let created: CreatedShare;
    try {
      created = await this.deps.api.create({
        durationMinutes: input.durationMinutes,
        planId: input.planId,
        label: input.label.trim().slice(0, MAX_LABEL_LENGTH),
      });
    } catch {
      this.set({ status: 'idle', error: 'create_failed' });
      return;
    }

    const share: ActiveShare = {
      id: created.id,
      shareUrl: created.share_url,
      expiresAt: Date.parse(created.expires_at),
      label: input.label.trim().slice(0, MAX_LABEL_LENGTH),
      batterySaver: await this.deps.getBatterySaver(),
    };
    try {
      await this.begin(share, input.notification);
    } catch {
      // The link exists but nothing can be sent: close it so nobody waits for a position.
      await this.deps.api.stop(share.id).catch(() => undefined);
      this.set({ status: 'idle', share: null, error: 'location_failed' });
      return;
    }
    await AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(share));
  }

  /** After a restart of the app: continues a share the user already started, if it has not expired. */
  async restore(notification: ServiceNotification): Promise<void> {
    if (this.snapshot.status !== 'idle') return;
    const raw = await AsyncStorage.getItem(ACTIVE_KEY);
    if (!raw) return;
    let share: ActiveShare;
    try {
      share = JSON.parse(raw) as ActiveShare;
    } catch {
      await AsyncStorage.removeItem(ACTIVE_KEY);
      return;
    }
    if (this.snapshot.status !== 'idle') return;
    if (share.expiresAt <= this.deps.now()) {
      await this.clearStored();
      this.set({ status: 'ended', share: null, endReason: 'expired' });
      return;
    }
    try {
      await this.begin(share, notification);
    } catch {
      this.set({ status: 'idle', share: null, error: 'location_failed' });
    }
  }

  private async begin(share: ActiveShare, notification: ServiceNotification): Promise<void> {
    this.sender = new PositionSender(share.id, sendIntervalMs(share.batterySaver), {
      api: this.deps.api,
      queue: this.deps.queue,
      now: this.deps.now,
      onEnded: () => void this.end('server'),
      onError: (code: SenderError | null) => {
        if (this.snapshot.status === 'active') this.set({ error: code });
      },
    });
    const sender = this.sender;
    this.unsubscribes = [
      this.deps.location.subscribe((samples) => sender.push(samples)),
      this.deps.location.subscribeErrors(() => {
        if (this.snapshot.status === 'active') this.set({ error: 'location_failed' });
      }),
    ];
    // The recorder may already run the location service: it is then shared and left running.
    this.ownsLocation = !(await this.deps.location.isRunning());
    try {
      if (this.ownsLocation) {
        await this.deps.location.start(share.batterySaver ? 'battery_saver' : 'normal', notification);
      }
    } catch (error) {
      this.teardown();
      throw error;
    }
    this.set({ status: 'active', share, endReason: null, error: null });
    const wait = share.expiresAt - this.deps.now();
    this.timer = setTimeout(() => void this.end('expired'), Math.min(Math.max(wait, 0), MAX_TIMER_MS));
  }

  /** Tries to send what is waiting, for example when the connection returns. */
  retry(): void {
    void this.sender?.flush();
  }

  /** One-tap stop: no more positions leave the device, then the server is told. */
  async stop(): Promise<void> {
    const share = this.snapshot.share;
    if (this.snapshot.status !== 'active' || !share) return;
    const stopped = await this.end('stopped');
    if (!stopped) return;
    try {
      await this.deps.api.stop(share.id);
    } catch (error) {
      // Already ended or expired on the server is fine; anything else must be shown.
      if (!(error instanceof ApiError && error.status === 410)) this.set({ error: 'stop_failed' });
    }
  }

  private async end(reason: EndReason): Promise<boolean> {
    if (this.snapshot.status !== 'active') return false;
    const share = this.snapshot.share;
    this.sender?.stop();
    this.teardown();
    this.set({ status: 'ended', endReason: reason, error: null });
    if (share) this.deps.queue.clear(share.id);
    await this.clearStored();
    if (this.ownsLocation) await this.deps.location.stop().catch(() => undefined);
    this.ownsLocation = false;
    return true;
  }

  private teardown(): void {
    for (const off of this.unsubscribes) off();
    this.unsubscribes = [];
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.sender = null;
  }

  private async clearStored(): Promise<void> {
    await AsyncStorage.removeItem(ACTIVE_KEY);
  }

  /** Goes back to the form after an ended share. */
  reset(): void {
    if (this.snapshot.status === 'ended') this.set({ ...INITIAL });
  }
}
