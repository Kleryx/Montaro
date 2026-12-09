import type { TrackUserLocation } from '@maplibre/maplibre-react-native';

/** `free`: the user moves the map; `follow`: centred on the user; `heading`: also rotated. */
export type TrackingMode = 'free' | 'follow' | 'heading';

/** The locate button cycles free -> follow -> heading -> free. */
export function nextTrackingMode(mode: TrackingMode): TrackingMode {
  if (mode === 'free') return 'follow';
  return mode === 'follow' ? 'heading' : 'free';
}

/** The compass button points the map north; in heading mode that ends the rotation. */
export function afterCompass(mode: TrackingMode): TrackingMode {
  return mode === 'heading' ? 'follow' : mode;
}

export function toCameraTracking(mode: TrackingMode): TrackUserLocation | undefined {
  if (mode === 'follow') return 'default';
  if (mode === 'heading') return 'heading';
  return undefined;
}

/** The native camera reports the mode it is really in (it drops to `null` when the user pans). */
export function fromCameraTracking(value: TrackUserLocation | null): TrackingMode {
  if (value === 'default' || value === 'course') return 'follow';
  if (value === 'heading') return 'heading';
  return 'free';
}
