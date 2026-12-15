import type { HazardType } from './api';
import { HAZARD_ICON_SVG } from './hazardIcons';

function svgUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * The coloured icon of a hazard type (#1295), the same drawing as on the map. Decorative: the type
 * is always also written as text next to it.
 */
export function HazardIcon({
  type,
  size = 28,
  className,
}: {
  type: HazardType;
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={svgUrl(HAZARD_ICON_SVG[type])}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className={`shrink-0 ${className ?? ''}`}
      data-hazard-icon={type}
    />
  );
}
