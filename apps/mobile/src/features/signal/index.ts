export { SignalConsentScreen } from './SignalConsentScreen';
export { SignalCollector, errorCodeOf, type SignalSnapshot } from './collector';
export { getSignalCollector, useSignalCollector } from './runtime';
export { isSampleDue, networkTypeFrom, distanceM } from './sampler';
export {
  MAX_BATCH_SIZE,
  SAMPLE_DISTANCE_M,
  SAMPLE_INTERVAL_MS,
  type NetworkType,
  type SignalSampleBody,
} from './types';
