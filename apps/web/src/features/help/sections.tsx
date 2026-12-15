import type { ReactNode } from 'react';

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
  focusable: false,
};

export interface HelpLink {
  href: string;
  /** Key under `help.sections.<id>` of the link's text; the section's own `link` when absent. */
  labelKey?: string;
}

export interface HelpSection {
  id: 'map' | 'legend' | 'find' | 'planner' | 'trail' | 'activity' | 'safety' | 'app';
  icon: ReactNode;
  /** Every address is a page that exists under `app/[locale]`. */
  links: HelpLink[];
}

/** The sections of the guide, in order; the texts are in the `help` messages. */
export const HELP_SECTIONS: HelpSection[] = [
  {
    id: 'map',
    links: [{ href: '/explore' }],
    icon: (
      <svg {...iconProps}>
        <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z" />
        <path d="M9 4v13.5M15 6.5V20" />
      </svg>
    ),
  },
  {
    id: 'legend',
    links: [{ href: '/explore' }],
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M8 9h8M8 12h8M8 15h5" />
      </svg>
    ),
  },
  {
    id: 'find',
    links: [{ href: '/trails' }],
    icon: (
      <svg {...iconProps}>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 5 5" />
      </svg>
    ),
  },
  {
    id: 'planner',
    links: [{ href: '/plan' }],
    icon: (
      <svg {...iconProps}>
        <circle cx="6" cy="18" r="2" />
        <circle cx="18" cy="6" r="2" />
        <path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5" />
      </svg>
    ),
  },
  {
    id: 'trail',
    links: [{ href: '/trails' }],
    icon: (
      <svg {...iconProps}>
        <path d="M3 20 9 8l4 7 3-5 5 10z" />
      </svg>
    ),
  },
  {
    id: 'activity',
    links: [{ href: '/activities' }],
    icon: (
      <svg {...iconProps}>
        <path d="M3 12h4l3-7 4 14 3-7h4" />
      </svg>
    ),
  },
  {
    id: 'safety',
    links: [
      { href: '/safety' },
      { href: '/safety/alerts', labelKey: 'alerts' },
      { href: '/safety/trip-plans', labelKey: 'tripPlans' },
    ],
    icon: (
      <svg {...iconProps}>
        <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
        <path d="M12 9v6M9 12h6" />
      </svg>
    ),
  },
  {
    id: 'app',
    links: [{ href: '/#landing-app' }],
    icon: (
      <svg {...iconProps}>
        <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
        <path d="M11 18.5h2" />
      </svg>
    ),
  },
];
