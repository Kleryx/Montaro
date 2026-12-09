/** Shared types and limits of the optional signal collection (Android only). */

export const NETWORK_TYPES = ['none', '2g', '3g', '4g', '5g'] as const;
export type NetworkType = (typeof NETWORK_TYPES)[number];

/** One sample, as the API wants it (`POST /api/v1/signal-samples`). */
export interface SignalSampleBody {
  lon: number;
  lat: number;
  recorded_at: string;
  network_type: NetworkType;
  signal_level: number | null;
  carrier_mcc_mnc: string | null;
}

/** A sample at most every 200 m or every 2 minutes. */
export const SAMPLE_DISTANCE_M = 200;
export const SAMPLE_INTERVAL_MS = 2 * 60 * 1000;

/** The API accepts 1 to 500 samples per request. */
export const MAX_BATCH_SIZE = 500;

/** While collecting, pending samples are also sent after this much time, when online. */
export const FLUSH_INTERVAL_MS = 10 * 60 * 1000;

/** Samples kept on the device while offline; the oldest are dropped past this. */
export const MAX_LOCAL_SAMPLES = 10_000;

export const SIGNAL_CONSENT_PATH = '/api/v1/me/signal-consent';
export const SIGNAL_SAMPLES_PATH = '/api/v1/signal-samples';

/** Machine codes of failures; the screen turns each into a translated message. */
export type SignalErrorCode =
  | 'unsupported_platform'
  | 'network_error'
  | 'unauthorized'
  | 'consent_required'
  | 'server_error';
