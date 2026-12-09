/** Ports and shapes of the Apple Health feature. Nothing here reads from Apple Health: only writes. */

/** Workout kinds Montaro writes; the iOS adapter maps each to an `HKWorkoutActivityType`. */
export type HealthWorkoutKind = 'hiking' | 'running' | 'cycling' | 'skiing' | 'snowshoeing' | 'other';

/** One point of the route, as the phone recorded it. */
export interface RoutePoint {
  lon: number;
  lat: number;
  /** Metres; `null` when the phone gave none. */
  ele: number | null;
  /** Unix time in milliseconds. */
  t: number;
  /** Horizontal accuracy in metres. */
  accuracy: number | null;
  /** m/s. */
  speed: number | null;
}

/** A workout ready to be written (`HKWorkout` with `HKWorkoutRoute`). */
export interface WorkoutInput {
  kind: HealthWorkoutKind;
  /** Unix time in milliseconds. */
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  distanceMeters: number;
  route: readonly RoutePoint[];
}

/** What the app asks of Apple Health: only write permission for workouts and routes. */
export interface HealthPort {
  isAvailable(): Promise<boolean>;
  /** Asks the write permission for workouts and routes; resolves `true` only when it was granted. */
  requestWriteAccess(): Promise<boolean>;
  /** Writes the workout; the route is written as part of it. Rejects when a write fails. */
  saveWorkout(input: WorkoutInput): Promise<void>;
}

/** Where the "save in Apple Health" choice is kept. Off by default. */
export interface HealthSettingStore {
  isEnabled(): Promise<boolean>;
  setEnabled(value: boolean): Promise<void>;
}

export type HealthErrorCode = 'unavailable' | 'permission_denied' | 'write_failed' | 'no_data';

export type EnableResult = { status: 'enabled' } | { status: 'error'; code: HealthErrorCode };
export type SaveResult =
  | { status: 'saved' }
  | { status: 'skipped' }
  | { status: 'error'; code: HealthErrorCode };
