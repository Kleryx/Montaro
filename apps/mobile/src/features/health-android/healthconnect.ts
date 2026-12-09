/** Android adapter over `react-native-health-connect`. Loaded only on Android; write-only. */
import { Linking, Platform } from 'react-native';

import type { HealthPort, WorkoutInput } from '../health-apple';
import { buildExerciseSession } from './mapping';

type HealthConnect = typeof import('react-native-health-connect');

/** Package of the Health Connect app (a separate app on Android 13 and older). */
export const HEALTH_CONNECT_PACKAGE = 'com.google.android.apps.healthdata';

async function load(): Promise<HealthConnect> {
  return import('react-native-health-connect');
}

/** Opens the Play Store page of Health Connect (market link first, the web page as fallback). */
export async function openHealthConnectInstall(): Promise<void> {
  try {
    await Linking.openURL(`market://details?id=${HEALTH_CONNECT_PACKAGE}`);
  } catch {
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${HEALTH_CONNECT_PACKAGE}`);
  }
}

export const healthConnectPort: HealthPort = {
  async isAvailable() {
    if (Platform.OS !== 'android') return false;
    const lib = await load();
    const status = await lib.getSdkStatus();
    if (status !== lib.SdkAvailabilityStatus.SDK_AVAILABLE) return false;
    return lib.initialize();
  },
  async requestWriteAccess() {
    if (Platform.OS !== 'android') return false;
    const lib = await load();
    // Only write permissions (no `read`): Montaro never reads Health Connect.
    const granted = await lib.requestPermission([
      { accessType: 'write', recordType: 'ExerciseSession' },
      { accessType: 'write', recordType: 'ExerciseRoute' },
    ]);
    // The session is the essential one; the route is written only when its permission was granted too.
    return granted.some(
      (permission) => permission.accessType === 'write' && permission.recordType === 'ExerciseSession',
    );
  },
  async saveWorkout(input: WorkoutInput) {
    if (Platform.OS !== 'android') throw new Error('health_connect_unavailable');
    const lib = await load();
    if (!(await lib.initialize())) throw new Error('health_connect_unavailable');
    const granted = await lib.getGrantedPermissions();
    const canWriteSession = granted.some(
      (permission) => permission.accessType === 'write' && permission.recordType === 'ExerciseSession',
    );
    if (!canWriteSession) throw new Error('health_connect_permission_lost');
    const canWriteRoute = granted.some(
      (permission) => permission.accessType === 'write' && permission.recordType === 'ExerciseRoute',
    );
    const session = buildExerciseSession(input);
    if (!canWriteRoute) delete session.exerciseRoute;
    await lib.insertRecords([session as never]);
  },
};
