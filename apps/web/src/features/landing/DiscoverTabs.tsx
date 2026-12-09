'use client';

import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useId, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';

export interface DiscoverLink {
  key: string;
  label: string;
  href: string | { pathname: '/explore'; query: Record<string, string> };
}

export interface DiscoverTab {
  key: 'massifs' | 'parks' | 'trails';
  links: DiscoverLink[];
}

/**
 * "Discover Romania's mountains" (#660): ARIA tabs (arrows, Home and End move between them) with
 * up to 15 links each, on 3 columns, and "Show more". The links come from the database; the page
 * passes only the tabs that have links, so an empty tab never shows.
 */
export function DiscoverTabs({ tabs }: { tabs: DiscoverTab[] }) {
  const t = useTranslations('landing');
  const base = useId();
  const [selected, setSelected] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const focus = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    setSelected(next);
    refs.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight') focus(index + 1);
    else if (event.key === 'ArrowLeft') focus(index - 1);
    else if (event.key === 'Home') focus(0);
    else if (event.key === 'End') focus(tabs.length - 1);
    else return;
    event.preventDefault();
  };

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label={t('discover.tabs')}
        className="-mx-4 flex gap-2 overflow-x-auto border-b border-border px-4 md:mx-0 md:px-0"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.key}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${tab.key}`}
            aria-selected={index === selected}
            aria-controls={`${base}-panel-${tab.key}`}
            tabIndex={index === selected ? 0 : -1}
            onClick={() => setSelected(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className="-mb-px min-h-11 shrink-0 border-b-2 border-transparent px-3 font-semibold whitespace-nowrap text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand aria-selected:border-text aria-selected:text-text"
          >
            {t(`discover.${tab.key}`)}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`${base}-panel-${tab.key}`}
          aria-labelledby={`${base}-tab-${tab.key}`}
          hidden={index !== selected}
          tabIndex={0}
          className="flex flex-col gap-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        >
          <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {tab.links.map((link) => (
              <li key={link.key} className="min-w-0">
                <Link
                  href={link.href}
                  className="inline-flex min-h-11 max-w-full items-center text-text-muted hover:text-text hover:underline"
                >
                  <span className="truncate">{link.label}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div>
            <Link
              href="/explore"
              className="inline-flex min-h-11 items-center font-semibold underline"
            >
              {t('discover.more')}
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
