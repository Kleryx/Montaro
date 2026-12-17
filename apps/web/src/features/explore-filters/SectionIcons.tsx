import type { ReactNode } from 'react';

export type SectionIconName =
  | 'activity'
  | 'effort'
  | 'length'
  | 'duration'
  | 'ascent'
  | 'technical'
  | 'marking'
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
  // a ruler: distance
  length: <path d="M3 9h18v6H3zM7 9v3M11 9v3M15 9v3M19 9v2" />,
  // a clock: time
  duration: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  // the zig-zag arrow going up, as for ascent everywhere in the app
  ascent: (
    <>
      <path d="M3 18 9 12l4 4 8-8" />
      <path d="M15 8h6v6" />
    </>
  ),
  // a trail marker post with a stripe
  marking: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="1.5" />
      <path d="M6 10h12v4H6z" />
    </>
  ),
  // a steep, rocky step with a hand hold: the technical difficulty
  technical: (
    <>
      <path d="M3 21h18L15 5l-3 6-2-2z" />
      <path d="M10.5 15.5l2-1.5 1.5 2" />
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

/** Simple outline icons, one in front of each filter of the filters panel (decorative). */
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
