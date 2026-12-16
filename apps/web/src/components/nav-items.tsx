import { type MouseEvent, type ReactNode, useSyncExternalStore } from 'react';

import { usePathname } from '@/i18n/navigation';

/** A shortcut in a desktop dropdown; `href` is always a route that exists under `app/[locale]`. */
export interface NavShortcut {
  href: string;
  key: string;
}

export interface NavItem {
  href: '/explore' | '/plan' | '/trails' | '/activities' | '/community' | '/safety';
  key: 'map' | 'plan' | 'explore' | 'activities' | 'community' | 'safety';
  icon: ReactNode;
  /** Empty: the item is a direct link, without a dropdown. */
  shortcuts: NavShortcut[];
  /** Other addresses that keep this item marked as the current one. */
  alsoActive?: string[];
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

/** The icon of each dropdown shortcut, by its key; same stroke style as the bar. */
export const SHORTCUT_ICONS: Record<string, ReactNode> = {
  map: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z" />
      <path d="M9 4v13.5M15 6.5V20" />
    </svg>
  ),
  compare: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  planner: (
    <svg {...iconProps} width={16} height={16}>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
    </svg>
  ),
  gpxCheck: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 14l2 2 4-4" />
    </svg>
  ),
  groups: (
    <svg {...iconProps} width={16} height={16}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5a6.5 6.5 0 0 1 3 5.5" />
    </svg>
  ),
  tours: (
    <svg {...iconProps} width={16} height={16}>
      <circle cx="12" cy="7" r="3.5" />
      <path d="M5 21a7 7 0 0 1 14 0" />
      <path d="M4 5.5 6.5 3 9 5.5" />
    </svg>
  ),
  journal: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2z" />
      <path d="M5 17a2 2 0 0 1 2-2h12M9 7h6M9 11h4" />
    </svg>
  ),
  dashboard: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M3 12h4l3-8 4 16 3-8h4" />
    </svg>
  ),
  trails: (
    <svg {...iconProps} width={16} height={16}>
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="5" r="2" />
      <path d="M8 19h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" />
    </svg>
  ),
  peaks: (
    <svg {...iconProps} width={16} height={16}>
      <path d="m3 20 6.5-11 4 6.5L16 12l5 8z" />
      <path d="M9.5 9V4l3 1.2-3 1.2" />
    </svg>
  ),
  savedList: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M6 3h12v18l-6-4-6 4z" />
    </svg>
  ),
  gear: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M8 7V5a4 4 0 0 1 8 0v2" />
      <rect x="4" y="7" width="16" height="14" rx="3" />
      <path d="M9 12h6" />
    </svg>
  ),
  safetyHome: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
    </svg>
  ),
  alerts: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M12 3 2 20h20z" />
      <path d="M12 10v4.5M12 17.5h.01" />
    </svg>
  ),
  tripPlans: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
      <path d="M9.5 10.5l2 2 3.5-4" />
    </svg>
  ),
  guides: (
    <svg {...iconProps} width={16} height={16}>
      <circle cx="12" cy="7" r="3.5" />
      <path d="M5 21a7 7 0 0 1 14 0" />
      <path d="m12 14 1 2-1 3-1-3z" />
    </svg>
  ),
  tutorials: (
    <svg {...iconProps} width={16} height={16}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m10 9 5 3-5 3z" />
    </svg>
  ),
  blog: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 10h8M8 14h8M8 17h5" />
    </svg>
  ),
  help: (
    <svg {...iconProps} width={16} height={16}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" />
    </svg>
  ),
  feed: (
    <svg {...iconProps} width={16} height={16}>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  ),
  clubs: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
      <circle cx="12" cy="10" r="2" />
      <path d="M8.5 16a3.5 3.5 0 0 1 7 0" />
    </svg>
  ),
  messages: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 10h8" />
    </svg>
  ),
  learn: (
    <svg {...iconProps} width={16} height={16}>
      <path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z" />
      <path d="M12 6v13.5" />
    </svg>
  ),
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: '/explore',
    key: 'map',
    shortcuts: [],
    icon: (
      <svg {...iconProps}>
        <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z" />
        <path d="M9 4v13.5M15 6.5V20" />
      </svg>
    ),
  },
  {
    href: '/plan',
    key: 'plan',
    shortcuts: [],
    icon: (
      <svg {...iconProps}>
        <circle cx="6" cy="18" r="2" />
        <circle cx="18" cy="6" r="2" />
        <path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5" />
      </svg>
    ),
  },
  {
    // Each page of the menu (Trails, Peaks, Tutorials...) adds its own entry to `shortcuts`.
    href: '/trails',
    key: 'explore',
    shortcuts: [
      { href: '/trails', key: 'trails' },
      { href: '/peaks', key: 'peaks' },
      { href: '/tours', key: 'tours' },
      { href: '/tutorials', key: 'tutorials' },
      { href: '/blog', key: 'blog' },
      { href: '/help', key: 'help' },
    ],
    alsoActive: ['/search', '/compare'],
    icon: (
      <svg {...iconProps}>
        <path d="M3 20 9 8l4 7 3-5 5 10z" />
      </svg>
    ),
  },
  {
    href: '/activities',
    key: 'activities',
    shortcuts: [],
    icon: (
      <svg {...iconProps}>
        <path d="M3 12h4l3-7 4 14 3-7h4" />
      </svg>
    ),
  },
  {
    href: '/community',
    key: 'community',
    shortcuts: [
      { href: '/community', key: 'feed' },
      { href: '/community/clubs', key: 'clubs' },
      { href: '/community/messages', key: 'messages' },
    ],
    icon: (
      <svg {...iconProps}>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
        <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5a6.5 6.5 0 0 1 3 5.5" />
      </svg>
    ),
  },
  {
    href: '/safety',
    key: 'safety',
    shortcuts: [
      { href: '/safety', key: 'safetyHome' },
      { href: '/safety/alerts', key: 'alerts' },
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

/** The shortcut of a menu the page belongs to: the longest matching address, so `/safety/alerts` wins over `/safety`. */
export function activeShortcut(pathname: string, item: NavItem): string | null {
  const hrefs = [
    item.href,
    ...item.shortcuts.map((shortcut) => shortcut.href),
    ...(item.alsoActive ?? []),
  ];
  const matches = hrefs.filter((href) => isActive(pathname, href));
  return matches.sort((a, b) => b.length - a.length)[0] ?? null;
}

/**
 * The address a click in the menus is going to, until the page changes (#1292). Without it the
 * clicked item became selected only once the new page had loaded, and in between the bar showed
 * neither the old nor the new item as it should: the flicker.
 */
let pending: { href: string; from: string } | null = null;
const listeners = new Set<() => void>();

function subscribePending(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readPending() {
  return pending;
}

/**
 * Marks the item for `href` as selected at once, on click. A click that opens a new tab or window
 * (modifier keys, middle button) changes nothing here.
 */
export function startNavigation(href: string, from: string, event?: MouseEvent<HTMLElement>): void {
  if (
    event &&
    (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
  ) {
    return;
  }
  pending = { href: href.split(/[?#]/)[0] ?? href, from };
  for (const listener of listeners) listener();
}

/**
 * The address the menus mark as current: the one being opened after a click, else the page's.
 * Once the page changes the click is spent, so a cancelled navigation does not stick.
 */
export function useNavPathname(): string {
  const pathname = usePathname();
  const next = useSyncExternalStore(subscribePending, readPending, () => null);
  return next && next.from === pathname ? next.href : pathname;
}
