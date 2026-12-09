import { mapActivityType, type HealthWorkoutKind, type RoutePoint, type WorkoutInput } from '../health-apple';

/** Health Connect `ExerciseType` codes (same values as `ExerciseType` in `react-native-health-connect`). */
export const EXERCISE_TYPE: Record<HealthWorkoutKind, number> = {
  other: 0, // OTHER_WORKOUT
  cycling: 8, // BIKING
  hiking: 37, // HIKING
  running: 56, // RUNNING
  skiing: 61, // SKIING
  snowshoeing: 63, // SNOWSHOEING
};

/** Montaro activity type -> Health Connect exercise type (via ferrata and the rest are "other workout"). */
export function exerciseTypeFor(kind: HealthWorkoutKind): number {
  return EXERCISE_TYPE[kind];
}

export { mapActivityType };

/** One point of the Health Connect route. */
export interface ExerciseRoutePoint {
  time: string;
  latitude: number;
  longitude: number;
  altitude?: { value: number; unit: 'meters' };
  horizontalAccuracy?: { value: number; unit: 'meters' };
}

/** The `ExerciseSessionRecord` handed to `insertRecords`. */
export interface ExerciseSession {
  recordType: 'ExerciseSession';
  exerciseType: number;
  startTime: string;
  endTime: string;
  exerciseRoute?: { route: ExerciseRoutePoint[] };
}

function validPoint(point: RoutePoint, startedAt: number, endedAt: number): boolean {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lon) <= 180 &&
    Number.isFinite(point.t) &&
    // Health Connect rejects a route with a point outside the session time.
    point.t >= startedAt &&
    point.t <= endedAt
  );
}

/**
 * Builds the exercise session with its route. Points outside the session time or with invalid
 * coordinates are left out; unknown altitude or accuracy are left out, never invented.
 */
export function buildExerciseSession(workout: WorkoutInput): ExerciseSession {
  const route = workout.route
    .filter((point) => validPoint(point, workout.startedAt, workout.endedAt))
    .sort((a, b) => a.t - b.t)
    .map((point): ExerciseRoutePoint => {
      const out: ExerciseRoutePoint = {
        time: new Date(point.t).toISOString(),
        latitude: point.lat,
        longitude: point.lon,
      };
      if (point.ele !== null && Number.isFinite(point.ele)) {
        out.altitude = { value: point.ele, unit: 'meters' };
      }
      if (point.accuracy !== null && Number.isFinite(point.accuracy) && point.accuracy >= 0) {
        out.horizontalAccuracy = { value: point.accuracy, unit: 'meters' };
      }
      return out;
    });
  return {
    recordType: 'ExerciseSession',
    exerciseType: exerciseTypeFor(workout.kind),
    startTime: new Date(workout.startedAt).toISOString(),
    endTime: new Date(workout.endedAt).toISOString(),
    ...(route.length > 0 ? { exerciseRoute: { route } } : {}),
  };
}
