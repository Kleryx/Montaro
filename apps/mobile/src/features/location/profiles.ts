import * as Location from 'expo-location';

export const LOCATION_PROFILES = ['normal', 'battery_saver'] as const;
export type LocationProfile = (typeof LOCATION_PROFILES)[number];

export interface ProfileParams {
  timeInterval: number;
  distanceInterval: number;
  accuracy: Location.LocationAccuracy;
}

/** `normal`: a point every 2 s / 5 m, high precision. `battery_saver`: 10 s / 25 m, balanced. */
export const PROFILE_PARAMS: Record<LocationProfile, ProfileParams> = {
  normal: { timeInterval: 2_000, distanceInterval: 5, accuracy: Location.Accuracy.High },
  battery_saver: {
    timeInterval: 10_000,
    distanceInterval: 25,
    accuracy: Location.Accuracy.Balanced,
  },
};

export function isLocationProfile(value: unknown): value is LocationProfile {
  return typeof value === 'string' && (LOCATION_PROFILES as readonly string[]).includes(value);
}
