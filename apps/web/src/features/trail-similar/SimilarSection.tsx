import type { TrailDetail } from '@/features/trail-page/api';

import { SimilarTrails } from './SimilarTrails';

/** Slot of the trail page: nearby trails of the same activity. Hidden when there are none. */
export function SimilarSection({ trail }: { trail: TrailDetail }) {
  return <SimilarTrails slug={trail.slug} />;
}
