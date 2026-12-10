'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';

export const TRAIL_TABS = [
  'overview',
  'conditions',
  'safety',
  'access',
  'photos',
  'reviews',
  'gear',
  'more',
] as const;
export type TrailTab = (typeof TRAIL_TABS)[number];

function isTab(value: string): value is TrailTab {
  return (TRAIL_TABS as readonly string[]).includes(value);
}

/** The tab named in the URL (`#vreme` style hashes are the tab ids), else the overview. */
function tabFromHash(): TrailTab {
  const hash = window.location.hash.slice(1);
  return isTab(hash) ? hash : 'overview';
}

function TabIcon({ tab }: { tab: TrailTab }) {
  const paths: Record<TrailTab, ReactNode> = {
    overview: <path d="M4 6h16M4 12h16M4 18h10" />,
    conditions: (
      <>
        <path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.6-1.5A3.5 3.5 0 1 1 17 18z" />
      </>
    ),
    safety: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />,
    access: (
      <>
        <rect x="5" y="4" width="14" height="12" rx="3" />
        <path d="M5 11h14M8 20l2-4M16 20l-2-4" />
      </>
    ),
    photos: (
      <>
        <rect x="3" y="6" width="18" height="14" rx="2" />
        <circle cx="12" cy="13" r="3.5" />
        <path d="M8 6l1.5-2h5L16 6" />
      </>
    ),
    reviews: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
    gear: <path d="M8 7V5a4 4 0 0 1 8 0v2M5 7h14l-1 14H6z" />,
    more: (
      <>
        <circle cx="5" cy="12" r="1.5" />
        <circle cx="12" cy="12" r="1.5" />
        <circle cx="19" cy="12" r="1.5" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {paths[tab]}
    </svg>
  );
}

/**
 * The trail page split into a few groups instead of one long column (design-local): a menu on the
 * left on large screens (a row of tabs on small ones) and only the chosen group in the middle. All
 * groups stay mounted, only hidden, so links between sections (`#trail-weather-title`) and the
 * places chosen on the map still find their target: the group holding it opens first.
 */
export function TrailTabs({
  panels,
  focusPoi,
  footer,
}: {
  panels: Record<TrailTab, ReactNode>;
  /** A place chosen on the map: its row is in the overview. */
  focusPoi: { id: string; nonce: number } | null;
  footer?: ReactNode;
}) {
  const t = useTranslations('trail-page');
  const base = useId();
  const [active, setActive] = useState<TrailTab>('overview');
  const panelsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActive(tabFromHash());
    const onHash = () => {
      const hash = window.location.hash.slice(1);
      if (isTab(hash)) setActive(hash);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const choose = useCallback((tab: TrailTab) => {
    setActive(tab);
    // The hash keeps the group on reload and when the link is shared, without a jump.
    window.history.replaceState(
      null,
      '',
      tab === 'overview' ? window.location.pathname + window.location.search : `#${tab}`,
    );
  }, []);

  // In the row of tabs on small screens, the chosen one is scrolled into the row's view.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const button = document.getElementById(`${base}-tab-${active}`);
    if (!list || !button || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({ left: button.offsetLeft - 16, behavior: 'smooth' });
  }, [active, base]);

  // Opens the group that holds `element`, then scrolls to it once it is shown.
  const reveal = useCallback(
    (element: HTMLElement, block: ScrollLogicalPosition = 'start') => {
      const panel = element.closest<HTMLElement>('[data-trail-tab]');
      const tab = panel?.dataset.trailTab;
      if (tab && isTab(tab)) choose(tab);
      requestAnimationFrame(() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        element.scrollIntoView({ block, behavior: reduce ? 'auto' : 'smooth' });
      });
    },
    [choose],
  );

  // A link to a section in another group: open that group first.
  useEffect(() => {
    const root = panelsRef.current;
    if (!root) return;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      const id = link?.getAttribute('href')?.slice(1);
      if (!id || isTab(id)) return;
      const target = document.getElementById(id);
      if (!target || !root.contains(target)) return;
      event.preventDefault();
      reveal(target);
      // Focus once the group is shown: a hidden element cannot take it.
      requestAnimationFrame(() => {
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [reveal]);

  useEffect(() => {
    if (!focusPoi) return;
    const row = document.getElementById(`trail-poi-${focusPoi.id}`);
    if (row) reveal(row, 'center');
  }, [focusPoi, reveal]);

  // A group chosen after scrolling down starts at its top, not in the middle of it.
  const openFromMenu = (tab: TrailTab) => {
    choose(tab);
    const panels = panelsRef.current;
    if (panels && panels.getBoundingClientRect().top < 0) {
      requestAnimationFrame(() => panels.scrollIntoView({ block: 'start' }));
    }
  };

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    const keys: Record<string, number> = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
    };
    let next: number | null = null;
    if (event.key in keys)
      next = (index + keys[event.key]! + TRAIL_TABS.length) % TRAIL_TABS.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = TRAIL_TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    const tab = TRAIL_TABS[next]!;
    choose(tab);
    document.getElementById(`${base}-tab-${tab}`)?.focus();
  };

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div
        ref={listRef}
        role="tablist"
        aria-label={t('tabs.label')}
        aria-orientation="vertical"
        className="sticky top-14 z-10 -mx-4 flex gap-1 overflow-x-auto border-b border-border bg-surface/95 px-4 py-1 backdrop-blur lg:top-[4.5rem] lg:mx-0 lg:flex-col lg:overflow-visible lg:rounded-card lg:border lg:bg-surface lg:p-2 lg:shadow-sm"
      >
        {TRAIL_TABS.map((tab, index) => (
          <button
            key={tab}
            id={`${base}-tab-${tab}`}
            type="button"
            role="tab"
            aria-selected={active === tab}
            aria-controls={`${base}-panel-${tab}`}
            tabIndex={active === tab ? 0 : -1}
            onClick={() => openFromMenu(tab)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control px-3 text-sm font-medium text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-selected:bg-brand aria-selected:font-semibold aria-selected:text-on-brand lg:w-full lg:justify-start"
          >
            <TabIcon tab={tab} />
            {t(`tabs.${tab}`)}
          </button>
        ))}
      </div>
      <div
        ref={panelsRef}
        className="min-w-0 scroll-mt-32 lg:scroll-mt-[4.5rem] [&_[id]]:scroll-mt-32 lg:[&_[id]]:scroll-mt-[5.5rem]"
      >
        {TRAIL_TABS.map((tab) => (
          <div
            key={tab}
            id={`${base}-panel-${tab}`}
            role="tabpanel"
            aria-labelledby={`${base}-tab-${tab}`}
            data-trail-tab={tab}
            hidden={active !== tab}
            className="flex flex-col gap-6"
          >
            {panels[tab]}
          </div>
        ))}
        {footer ? <div className="mt-6">{footer}</div> : null}
      </div>
    </div>
  );
}
