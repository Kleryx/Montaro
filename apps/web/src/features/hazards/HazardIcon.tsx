import type { HazardType } from './api';

const SHAPES: Record<HazardType, string> = {
  // Each type has its own shape, so the type never depends on colour.
  bear: 'M5 18c0-5 3-9 7-9s7 4 7 9H5zM6 8a2 2 0 1 1 0-.1zM18 8a2 2 0 1 1 0-.1z',
  sheepdog: 'M4 18l3-8 4 3 3-5 6 10H4z',
  infrastructure: 'M4 19h16M6 19V8h12v11M9 8V5h6v3',
  rockfall: 'M12 4l6 5-2 8H8L6 9l6-5z',
  other: 'M12 4l9 16H3L12 4zM12 10v4M12 17v.5',
};

/** A decorative icon of the hazard type; the type is always also written as text. */
export function HazardIcon({ type, className }: { type: HazardType; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      data-hazard-icon={type}
    >
      <path d={SHAPES[type]} />
    </svg>
  );
}
