import type { CampKind } from '@/features/planner/types';

/** The POI category whose icon a kind of camp has, on the map (`poi-<category>`) and in the panel. */
export const CAMP_ICON: Record<CampKind, string> = {
  tent: 'camp_site',
  refuge: 'wilderness_hut',
  hut: 'alpine_hut',
};
