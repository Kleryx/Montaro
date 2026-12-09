import type { ReactNode } from 'react';

/** A shortcut in a desktop dropdown; `href` is always a route that exists under `app/[locale]`. */
export interface NavShortcut {
  href: string;
  key: string;
}

export interface NavItem {
  href: '/explore' | '/plan' | '/activities' | '/saved' | '/safety';
  key: 'explore' | 'plan' | 'activities' | 'saved' | 'safety';
  icon: ReactNode;
  shortcuts: NavShortcut[];
}

const iconProps = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: '/explore',
    key: 'explore',
    shortcuts: [
      { href: '/explore', key: 'map' },
      { href: '/search', key: 'search' },
      { href: '/compare', key: 'compare' },
    ],
    icon: (
      <svg {...iconProps}>
        <path d="M3 20 9 8l4 7 3-5 5 10z" />
      </svg>
    ),
  },
  {
    href: '/plan',
    key: 'plan',
    shortcuts: [
      { href: '/plan', key: 'planner' },
      { href: '/train-day', key: 'train' },
      { href: '/groups', key: 'groups' },
    ],
    icon: (
      <svg {...iconProps}>
        <circle cx="6" cy="18" r="2" />
        <circle cx="18" cy="6" r="2" />
        <path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5" />
      </svg>
    ),
  },
  {
    href: '/activities',
    key: 'activities',
    shortcuts: [
      { href: '/activities', key: 'journal' },
      { href: '/activities/dashboard', key: 'dashboard' },
      { href: '/activities/peaks', key: 'peaks' },
    ],
    icon: (
      <svg {...iconProps}>
        <path d="M3 12h4l3-7 4 14 3-7h4" />
      </svg>
    ),
  },
  {
    href: '/saved',
    key: 'saved',
    shortcuts: [
      { href: '/saved', key: 'savedList' },
      { href: '/gear', key: 'gear' },
    ],
    icon: (
      <svg {...iconProps}>
        <path d="M6 3h12v18l-6-4-6 4z" />
      </svg>
    ),
  },
  {
    href: '/safety',
    key: 'safety',
    shortcuts: [
      { href: '/safety', key: 'safetyHome' },
      { href: '/safety/alerts', key: 'alerts' },
      { href: '/safety/trip-plans', key: 'tripPlans' },
      { href: '/guides', key: 'guides' },
      { href: '/learn', key: 'learn' },
    ],
    icon: (
      <svg {...iconProps}>
        <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
        <path d="M12 9v6M9 12h6" />
      </svg>
    ),
  },
];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
