import type { ActivityType } from '../recording/types';
import type { HealthWorkoutKind, RoutePoint, WorkoutInput } from './types';

/**
 * Montaro activity type -> Apple Health workout kind. Apple has no type for ski touring,
 * snowshoeing or via ferrata, so the closest one is used (skiing, snow sports) or "other".
 */
export function mapActivityType(type: ActivityType): HealthWorkoutKind {
  switch (type) {
    case 'hiking':
      return 'hiking';
    case 'running':
      return 'running';
    case 'bicycle':
    case 'mtb':
      return 'cycling';
    case 'ski_touring':
      return 'skiing';
    case 'snowshoe':
      return 'snowshoeing';
    default:
      return 'other';
  }
}

export interface FinishedActivity {
  type: ActivityType;
  startedAt: number;
  finishedAt: number;
  /** Time spent moving, in ms; the elapsed time is used when missing. */
  movingMs?: number | null;
  distanceM: number;
  points: readonly RoutePoint[];
}

/** Builds the workout from a finished recording; returns `null` when there is nothing valid to write. */
export function buildWorkout(activity: FinishedActivity): WorkoutInput | null {
  const elapsedMs = activity.finishedAt - activity.startedAt;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return null;
  if (!Number.isFinite(activity.distanceM) || activity.distanceM < 0) return null;
  const movingMs =
    activity.movingMs != null && activity.movingMs > 0
      ? Math.min(activity.movingMs, elapsedMs)
      : elapsedMs;
  return {
    kind: mapActivityType(activity.type),
    startedAt: activity.startedAt,
    endedAt: activity.finishedAt,
    durationSeconds: movingMs / 1000,
    distanceMeters: activity.distanceM,
    route: activity.points,
  };
}
