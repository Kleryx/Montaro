import type { TrailDetail } from '@/features/trail-page/api';

import { AreaRulesCards } from './AreaRulesCards';

/**
 * Slot of the trail page: the rules of the protected areas the trail crosses. Nothing is shown
 * for a trail that crosses none.
 */
export function AreaRulesSection({ trail }: { trail: TrailDetail }) {
  if (!trail.areas.some((area) => area.kind === 'protected_area')) return null;
  return <AreaRulesCards slug={trail.slug} />;
}
