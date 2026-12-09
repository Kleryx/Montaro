/** iOS adapter over `@kingstinct/react-native-healthkit`. Loaded only on iOS; write-only. */
import { Platform } from 'react-native';

import type { HealthPort, HealthWorkoutKind, WorkoutInput } from './types';

type HealthKit = typeof import('@kingstinct/react-native-healthkit');

async function load(): Promise<HealthKit> {
  return import('@kingstinct/react-native-healthkit');
}

function activityType(lib: HealthKit, kind: HealthWorkoutKind): number {
  const types = lib.WorkoutActivityType;
  switch (kind) {
    case 'hiking':
      return types.hiking;
    case 'running':
      return types.running;
    case 'cycling':
      return types.cycling;
    case 'skiing':
      return types.crossCountrySkiing;
    case 'snowshoeing':
      return types.snowSports;
    default:
      return types.other;
  }
}

export const healthKitPort: HealthPort = {
  async isAvailable() {
    if (Platform.OS !== 'ios') return false;
    const lib = await load();
    return lib.isHealthDataAvailableAsync();
  },
  async requestWriteAccess() {
    if (Platform.OS !== 'ios') return false;
    const lib = await load();
    // Only write permission (no `toRead`): Montaro never reads Apple Health.
    await lib.requestAuthorization({
      toShare: ['HKWorkoutTypeIdentifier', 'HKWorkoutRouteTypeIdentifier'],
    });
    // Apple hides read answers, but the write status is visible: "denied" means the user refused.
    const status = lib.authorizationStatusFor('HKWorkoutTypeIdentifier');
    return status === lib.AuthorizationStatus.sharingAuthorized;
  },
  async saveWorkout(input: WorkoutInput) {
    if (Platform.OS !== 'ios') throw new Error('apple_health_unavailable');
    const lib = await load();
    const workout = await lib.saveWorkoutSample(
      activityType(lib, input.kind) as never,
      [],
      new Date(input.startedAt),
      new Date(input.endedAt),
      { distance: input.distanceMeters },
    );
    if (input.route.length > 0) {
      const saved = await workout.saveWorkoutRoute(
        input.route.map((point) => ({
          latitude: point.lat,
          longitude: point.lon,
          altitude: point.ele ?? 0,
          date: new Date(point.t),
          horizontalAccuracy: point.accuracy ?? 0,
          verticalAccuracy: point.ele === null ? -1 : 0,
          speed: point.speed ?? -1,
          course: -1,
        })),
      );
      if (!saved) throw new Error('apple_health_route_failed');
    }
  },
};
