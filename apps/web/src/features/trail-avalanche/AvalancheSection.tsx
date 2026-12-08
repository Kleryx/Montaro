import type { TrailDetail } from '@/features/trail-page/api';

import { TrailAvalanche } from './TrailAvalanche';

/** Slot of the trail page: the active official avalanche bulletin. Hidden when there is none. */
export function AvalancheSection({ trail }: { trail: TrailDetail }) {
  return <TrailAvalanche slug={trail.slug} />;
}
