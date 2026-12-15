import type { ReactNode } from 'react';

import type { SectionKey } from './menu';

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

const ICONS: Record<SectionKey | 'home', ReactNode> = {
  home: <path d="m3 11 9-8 9 8M5 10v10h5v-6h4v6h5V10" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.5-3.6 3-5.5 6.5-5.5s6 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .6 3.2 2.3 3.5 5.2" />
    </>
  ),
  moderation: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.1 8.2 7.5 9.5 4.4-1.3 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m9 12 2.2 2.2L15.5 10" />
    </>
  ),
  trails: (
    <>
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16" />
    </>
  ),
  verification: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.3 2.8 2.8L16.3 9.5" />
    </>
  ),
  summitRoutes: <path d="m3 20 6.5-11 3.5 5.5 2.5-3.5L21 20H3ZM9.5 9V4l3 1.5-3 1.5" />,
  overrides: <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3ZM14.5 7.5l3 3" />,
  alerts: (
    <>
      <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" />
      <path d="M10 21h4" />
    </>
  ),
  avalanche: <path d="m2.5 20 6-10 3.5 5 3-4.5 6.5 9.5h-19ZM8.5 10l1.8 2.8" />,
  markingReports: <path d="M5 21V4M5 5h11l-2 4 2 4H5" />,
  imports: <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M4 20h16" />,
  audit: (
    <>
      <path d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  organizations: (
    <>
      <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 10h5a1 1 0 0 1 1 1v10M2.5 21h19" />
      <path d="M8 8h2M8 12h2M8 16h2" />
    </>
  ),
  areas: (
    <>
      <path d="m3 6 6-2.5 6 2.5 6-2.5v14.5L15 20.5 9 18l-6 2.5V6Z" />
      <path d="M9 3.5V18M15 6v14.5" />
    </>
  ),
  areaRules: (
    <>
      <path d="M4 6h10M4 12h6M4 18h10" />
      <circle cx="18" cy="6" r="2" />
      <circle cx="14" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </>
  ),
  insights: <path d="M4 20V10m6 10V4m6 16v-7m5 7H3" />,
  photoStorage: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10.5" r="1.8" />
      <path d="m21 16-5-4.5L7 19" />
    </>
  ),
};

/** A decorative icon for a menu entry; the label next to it carries the meaning. */
export function MenuIcon({ name }: { name: SectionKey | 'home' }) {
  return <Svg>{ICONS[name]}</Svg>;
}
