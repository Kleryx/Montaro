import type { ReactNode } from 'react';

import type { ActivityType } from './activities';

const PATHS: Record<ActivityType, ReactNode> = {
  hiking: (
    <>
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="m10 21 2-6-3-3 2-5 3 3 3 1M12 15l3 2v4M8 12l-2 4" />
    </>
  ),
  mtb: (
    <>
      <circle cx="5.5" cy="16" r="3.5" />
      <circle cx="18.5" cy="16" r="3.5" />
      <path d="M5.5 16 9 8h5l4.5 8M9 8 12 16M14 8l-1-3h-2" />
    </>
  ),
  bicycle: (
    <>
      <circle cx="5.5" cy="16" r="3.5" />
      <circle cx="18.5" cy="16" r="3.5" />
      <path d="M5.5 16 10 9h6l2.5 7M10 9l2.5 7H5.5M16 9l-1-3h2" />
    </>
  ),
  running: (
    <>
      <circle cx="14" cy="4.5" r="1.8" />
      <path d="m6 20 4-5 3 1 1 4M10 15l1-5 4 2 3-2M11 10 8 11" />
    </>
  ),
  ski_touring: (
    <>
      <circle cx="15" cy="4.5" r="1.8" />
      <path d="m3 19 18-4M8 12l4-3 4 3-2 3M12 9l-1-2" />
    </>
  ),
  snowshoe: (
    <>
      <ellipse cx="12" cy="14" rx="4" ry="7" />
      <path d="M12 7v14M8.5 11h7M8.5 17h7" />
    </>
  ),
  via_ferrata: (
    <>
      <path d="M4 21 11 5l3 5 2-3 4 14z" />
      <path d="M11 9v3M13 13v3" />
    </>
  ),
};

/** Decorative icon of an activity; always shown next to its text, never alone. */
export function ActivityIcon({ type, size = 20 }: { type: ActivityType; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-activity-icon={type}
    >
      {PATHS[type]}
    </svg>
  );
}
