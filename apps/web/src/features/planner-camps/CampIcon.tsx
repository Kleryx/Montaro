import { POI_ICON_SVG } from '@/features/map-layers/poiIcons';
import type { CampKind } from '@/features/planner/types';

import { CAMP_ICON } from './icons';

/** The same symbol as on the map; always next to its name, never alone. */
export function CampIcon({ kind, size = 24 }: { kind: CampKind; size?: number }) {
  const svg = POI_ICON_SVG[CAMP_ICON[kind]] ?? '';
  return (
    // eslint-disable-next-line @next/next/no-img-element -- an inline symbol, nothing to optimise
    <img
      src={`data:image/svg+xml,${encodeURIComponent(svg)}`}
      alt=""
      width={size}
      height={size}
      className="shrink-0"
    />
  );
}
