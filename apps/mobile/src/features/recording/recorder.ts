/**
 * The recorder: ties the state machine, the location service and the SQLite store together.
 * It lives outside React so points keep being written when no screen is open (background task).
 * Positions go to the server only at the end, through the send queue.
 */
import type {
  LocationProfile,
  LocationSample,
  PermissionOutcome,
  ServiceNotification,
} from '../location';
import {
  INITIAL_STATE,
  reduce,
  type MachineEvent,
  type MachineState,
} from './machine';
import { buildActivityBody, type ActivityBody } from './payload';
import { MAX_ACCURACY_M, statsFromPoints, type TrackPoint } from './stats';
import type { RecordingStore } from './store';
import { DEFAULT_VISIBILITY, type ActivityType, type Visibility } from './types';
import { newClientId } from './uuid';

export const SETTING_AUTO_PAUSE = 'recording.auto_pause';
export const SETTING_PROFILE = 'recording.profile';
const TICK_MS = 5_000;

export type RecorderErrorCode = 'location_failed' | 'location_error' | 'storage_failed';

export interface LocationPort {
  subscribe(listener: (samples: LocationSample[]) => void): () => void;
  subscribeErrors(listener: (error: Error) => void): () => void;
  start(profile: LocationProfile, notification: ServiceNotification): Promise<void>;
  stop(): Promise<void>;
}

export interface RecorderDeps {
  store: RecordingStore;
  location: LocationPort;
  /** Puts the body in the send queue as `POST /api/v1/activities`. */
  enqueue(body: ActivityBody): void;
  requestPermissions(): Promise<PermissionOutcome>;
  /** Called once when a finished activity is saved (e.g. to write it in Apple Health). Must not throw. */
  onSaved?(activity: SavedActivity): void;
  now?: () => number;
  newId?: () => string;
}

export interface SavedActivity {
  type: ActivityType;
  startedAt: number;
  finishedAt: number;
  movingMs: number;
  distanceM: number;
  points: readonly TrackPoint[];
}

export type StartResult = PermissionOutcome | { status: 'error'; code: RecorderErrorCode };

export interface RecorderSnapshot {
  machine: MachineState;
  /** `[lon, lat]` of the recorded points, for the line on the map. */
  track: readonly [number, number][];
  profile: LocationProfile;
  error: RecorderErrorCode | null;
}

export interface SaveInput {
  name: string;
  type: ActivityType;
  visibility?: Visibility;
  planId?: string | null;
  trailId?: string | null;
}

function toTrackPoint(sample: LocationSample): TrackPoint {
  return { ...sample };
}

export class Recorder {
  private machine: MachineState = INITIAL_STATE;
  private track: [number, number][] = [];
  private profile: LocationProfile = 'normal';
  private error: RecorderErrorCode | null = null;
  private type: ActivityType = 'hiking';
  private seq = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private snapshot: RecorderSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;
  private readonly newId: () => string;
  private unsubscribe: Array<() => void> = [];
  readonly ready: Promise<void>;

  constructor(private readonly deps: RecorderDeps) {
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? newClientId;
    this.snapshot = this.makeSnapshot();
    this.unsubscribe = [
      deps.location.subscribe((samples) => void this.onSamples(samples)),
      deps.location.subscribeErrors(() => this.fail('location_error')),
    ];
    this.ready = this.init();
  }

  dispose(): void {
    this.unsubscribe.forEach((fn) => fn());
    this.unsubscribe = [];
    this.stopTimer();
  }

  getSnapshot = (): RecorderSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The type of the activity being recorded (chosen at the start, editable at the end). */
  get activityType(): ActivityType {
    return this.type;
  }

  // --- state ---------------------------------------------------------------

  private makeSnapshot(): RecorderSnapshot {
    return { machine: this.machine, track: this.track, profile: this.profile, error: this.error };
  }

  private emit(): void {
    this.snapshot = this.makeSnapshot();
    for (const listener of [...this.listeners]) listener();
  }

  private fail(code: RecorderErrorCode): void {
    this.error = code;
    this.emit();
  }

  /** Runs one event through the machine and saves a change of status. */
  private dispatch(event: MachineEvent): void {
    const before = this.machine;
    this.machine = reduce(before, event);
    const { clientId, status } = this.machine;
    if (clientId !== null && status !== before.status) {
      if (status === 'paused' || status === 'recording') {
        this.persist(() => this.deps.store.setStatus(clientId, status));
      }
    }
    this.emit();
  }

  private persist(action: () => void): void {
    try {
      action();
    } catch {
      this.error = 'storage_failed';
    }
  }

  private async init(): Promise<void> {
    const { store } = this.deps;
    try {
      const autoPause = store.getSetting<boolean>(SETTING_AUTO_PAUSE, true);
      const profile = store.getSetting<string>(SETTING_PROFILE, 'normal');
      this.profile = profile === 'battery_saver' ? 'battery_saver' : 'normal';
      this.machine = reduce(this.machine, { type: 'setAutoPause', value: autoPause });
      const unfinished = store.findUnfinished();
      if (unfinished) this.restoreFrom(unfinished.clientId, unfinished);
    } catch {
      this.error = 'storage_failed';
    }
    this.emit();
  }

  /** After a restart: rebuilds the stats from the points already on disk. */
  private restoreFrom(
    clientId: string,
    row: { type: ActivityType; startedAt: number; finishedAt: number | null; status: string },
  ): void {
    const points = this.deps.store.points(clientId);
    this.type = row.type;
    this.track = points.map((p): [number, number] => [p.lon, p.lat]);
    this.seq = points.length === 0 ? 0 : this.deps.store.nextSeq(clientId);
    this.machine = reduce(this.machine, {
      type: 'restore',
      status: row.status === 'finished' ? 'finished' : 'interrupted',
      clientId,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      stats: statsFromPoints(points),
    });
  }

  // --- points --------------------------------------------------------------

  private async onSamples(samples: LocationSample[]): Promise<void> {
    await this.ready;
    const { clientId, status } = this.machine;
    if (clientId === null) return;
    for (const sample of samples) {
      if (sample.accuracy !== null && sample.accuracy > MAX_ACCURACY_M) continue;
      const point = toTrackPoint(sample);
      const current = this.machine.status;
      if (current === 'recording' || current === 'paused') {
        this.dispatch({ type: 'point', point });
        if (current === 'recording') this.append(clientId, point);
      } else if (current === 'interrupted') {
        // Nobody confirmed yet, but the track must not lose the points; stats are rebuilt later.
        this.append(clientId, point);
      }
    }
    if (status === 'interrupted') this.emit();
  }

  private append(clientId: string, point: TrackPoint): void {
    this.persist(() => this.deps.store.appendPoint(clientId, this.seq, point));
    this.seq += 1;
    this.track.push([point.lon, point.lat]);
  }

  // --- commands ------------------------------------------------------------

  async setAutoPause(value: boolean): Promise<void> {
    await this.ready;
    this.persist(() => this.deps.store.setSetting(SETTING_AUTO_PAUSE, value));
    this.dispatch({ type: 'setAutoPause', value });
  }

  async setProfile(profile: LocationProfile, notification: ServiceNotification): Promise<void> {
    await this.ready;
    this.profile = profile;
    this.persist(() => this.deps.store.setSetting(SETTING_PROFILE, profile));
    const { status } = this.machine;
    if (status === 'recording' || status === 'paused') {
      try {
        await this.deps.location.start(profile, notification);
      } catch {
        this.error = 'location_failed';
      }
    }
    this.emit();
  }

  async start(type: ActivityType, notification: ServiceNotification): Promise<StartResult> {
    await this.ready;
    if (this.machine.status !== 'idle') return { status: 'error', code: 'storage_failed' };
    this.error = null;
    const permission = await this.deps.requestPermissions();
    if (permission.status !== 'granted') return permission;
    const clientId = this.newId();
    const startedAt = this.now();
    try {
      this.deps.store.create({ clientId, type, startedAt });
    } catch {
      this.fail('storage_failed');
      return { status: 'error', code: 'storage_failed' };
    }
    try {
      await this.deps.location.start(this.profile, notification);
    } catch {
      this.persist(() => this.deps.store.delete(clientId));
      this.fail('location_failed');
      return { status: 'error', code: 'location_failed' };
    }
    this.type = type;
    this.track = [];
    this.seq = 0;
    this.dispatch({ type: 'start', clientId, now: startedAt });
    this.startTimer();
    return { status: 'granted' };
  }

  pause(): void {
    this.dispatch({ type: 'pause', now: this.now() });
  }

  /** Resumes a pause, or continues a recording found after a restart. */
  async resume(notification: ServiceNotification): Promise<void> {
    const { status, clientId } = this.machine;
    if (status === 'interrupted' && clientId !== null) {
      try {
        await this.deps.location.start(this.profile, notification);
      } catch {
        this.fail('location_failed');
        return;
      }
      this.restoreStats(clientId);
      this.dispatch({ type: 'resume', now: this.now() });
      this.persist(() => this.deps.store.setStatus(clientId, 'recording'));
      this.startTimer();
      return;
    }
    this.dispatch({ type: 'resume', now: this.now() });
  }

  /** Stops the recording and shows the form to name and save it. */
  async finish(): Promise<void> {
    const { clientId, status } = this.machine;
    if (clientId === null || (status !== 'recording' && status !== 'paused' && status !== 'interrupted')) {
      return;
    }
    this.stopTimer();
    await this.deps.location.stop().catch(() => undefined);
    if (status === 'interrupted') this.restoreStats(clientId);
    const finishedAt = this.now();
    this.dispatch({ type: 'finish', now: finishedAt });
    this.persist(() => this.deps.store.setStatus(clientId, 'finished', finishedAt));
  }

  /** Saves on the device and puts the activity in the send queue with its stable `client_id`. */
  save(input: SaveInput): void {
    const { clientId, startedAt, finishedAt, stats, status } = this.machine;
    if (status !== 'finished' || clientId === null || startedAt === null) return;
    const visibility = input.visibility ?? DEFAULT_VISIBILITY;
    const body = buildActivityBody({
      clientId,
      type: input.type,
      name: input.name,
      startedAt,
      points: this.deps.store.points(clientId),
      planId: input.planId,
      trailId: input.trailId,
      visibility,
    });
    this.deps.enqueue(body);
    try {
      this.deps.onSaved?.({
        type: input.type,
        startedAt,
        finishedAt: finishedAt ?? this.now(),
        movingMs: stats.movingMs,
        distanceM: stats.distanceM,
        points: this.deps.store.points(clientId),
      });
    } catch {
      // A failure of an extra destination never stops the activity from being saved.
    }
    this.deps.store.markQueued(clientId, {
      name: body.name,
      type: input.type,
      visibility,
      finishedAt: finishedAt ?? this.now(),
      statsJson: JSON.stringify({
        distance_m: stats.distanceM,
        moving_time_s: Math.round(stats.movingMs / 1000),
        ascent_m: stats.ascentM,
        descent_m: stats.descentM,
        max_ele_m: stats.maxEleM,
      }),
    });
    this.resetState();
  }

  async discard(): Promise<void> {
    const { clientId } = this.machine;
    this.stopTimer();
    await this.deps.location.stop().catch(() => undefined);
    if (clientId !== null) this.persist(() => this.deps.store.delete(clientId));
    this.resetState();
  }

  private resetState(): void {
    this.machine = reduce(this.machine, { type: 'reset' });
    this.track = [];
    this.seq = 0;
    this.error = null;
    this.emit();
  }

  private restoreStats(clientId: string): void {
    const points = this.deps.store.points(clientId);
    this.track = points.map((p): [number, number] => [p.lon, p.lat]);
    this.seq = this.deps.store.nextSeq(clientId);
    this.machine = { ...this.machine, stats: statsFromPoints(points) };
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = setInterval(() => this.dispatch({ type: 'tick', now: this.now() }), TICK_MS);
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
