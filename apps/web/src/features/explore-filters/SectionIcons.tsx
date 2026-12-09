import type { ReactNode } from 'react';

export type SectionIconName =
  | 'activity'
  | 'effort'
  | 'lengthDuration'
  | 'ascent'
  | 'marking'
  | 'other'
  | 'area'
  | 'sort';

const PATHS: Record<SectionIconName, ReactNode> = {
  // a walking figure: head and a striding body
  activity: (
    <>
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="M9 21l2.5-6-2-3 3-3.5 3 3 3 .5M12.5 8.5L9 11l-2 3.5" />
    </>
  ),
  // a gauge with a needle
  effort: (
    <>
      <path d="M4 17a8 8 0 1116 0" />
      <path d="M12 17l4-5" />
      <path d="M12 6.5V8M6.2 9.2l1.1 1.1M17.8 9.2l-1.1 1.1" />
    </>
  ),
  // a ruler with a clock hand: distance and time
  lengthDuration: (
    <>
      <path d="M3 17h18M3 13v8M21 13v8M8 17v3M13 17v3M17.5 17v3" />
      <circle cx="12" cy="7" r="3.8" />
      <path d="M12 5v2l1.4 1" />
    </>
  ),
  // a mountain with an upward arrow
  ascent: (
    <>
      <path d="M3 20l6-10 4 6 2-3 6 7z" />
      <path d="M17 4v5M14.8 6.2L17 4l2.2 2.2" />
    </>
  ),
  // a trail marker post with a stripe
  marking: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="1.5" />
      <path d="M6 10h12v4H6z" />
    </>
  ),
  // sliders
  other: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  // a map pin
  area: (
    <>
      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0113 0c0 5-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  // sort arrows
  sort: <path d="M8 5v14M4.5 15.5L8 19l3.5-3.5M16 19V5M12.5 8.5L16 5l3.5 3.5" />,
};

/** Simple outline icons for the sections of the filters panel (decorative). */
export function SectionIcon({ name, size = 22 }: { name: SectionIconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}
