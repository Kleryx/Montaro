/**
 * The shared location service: one background task (`montaro-location`) that other features
 * subscribe to. Positions are never sent anywhere from here.
 */
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { PROFILE_PARAMS, type LocationProfile } from './profiles';

export const LOCATION_TASK = 'montaro-location';

export interface LocationSample {
  lon: number;
  lat: number;
  ele: number | null;
  /** Unix time in milliseconds. */
  t: number;
  accuracy: number | null;
  /** Speed in m/s when the device reports one. */
  speed: number | null;
}

export interface ServiceNotification {
  title: string;
  body: string;
}

export type SampleListener = (samples: LocationSample[]) => void;
export type ErrorListener = (error: Error) => void;

export function toSample(location: Location.LocationObject): LocationSample {
  const { coords } = location;
  return {
    lon: coords.longitude,
    lat: coords.latitude,
    ele: coords.altitude ?? null,
    t: location.timestamp,
    accuracy: coords.accuracy ?? null,
    speed: coords.speed !== null && coords.speed !== undefined && coords.speed >= 0 ? coords.speed : null,
  };
}

export class LocationService {
  private readonly listeners = new Set<SampleListener>();
  private readonly errorListeners = new Set<ErrorListener>();

  /** Gets every batch of positions the background task delivers. */
  subscribe(listener: SampleListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribeErrors(listener: ErrorListener): () => void {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  dispatch(samples: LocationSample[]): void {
    if (samples.length === 0) return;
    for (const listener of [...this.listeners]) listener(samples);
  }

  dispatchError(error: Error): void {
    for (const listener of [...this.errorListeners]) listener(error);
  }

  async isRunning(): Promise<boolean> {
    return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
  }

  /** Starts (or restarts with new parameters) the updates. The foreground service keeps them alive. */
  async start(profile: LocationProfile, notification: ServiceNotification): Promise<void> {
    const params = PROFILE_PARAMS[profile];
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: params.accuracy,
      timeInterval: params.timeInterval,
      distanceInterval: params.distanceInterval,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      activityType: Location.ActivityType.Fitness,
      foregroundService: {
        notificationTitle: notification.title,
        notificationBody: notification.body,
        killServiceOnDestroy: false,
      },
    });
  }

  async stop(): Promise<void> {
    if (await this.isRunning()) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

export const locationService = new LocationService();

TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(
  LOCATION_TASK,
  ({ data, error }) => {
    if (error) {
      locationService.dispatchError(new Error(error.message));
      return;
    }
    locationService.dispatch((data?.locations ?? []).map(toSample));
  },
);
