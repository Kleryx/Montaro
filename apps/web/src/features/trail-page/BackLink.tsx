'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';

const PAGES = [
  'explore',
  'search',
  'saved',
  'collections',
  'compare',
  'map',
  'plan',
  'trips',
  'guides',
  'learn',
  'gear',
  'groups',
  'places',
] as const;
type PageKey = (typeof PAGES)[number] | 'trail' | 'home';

interface Origin {
  page: PageKey;
  /** The path (without the locale) and the query of the page the visitor came from. */
  href: string;
}

const FALLBACK: Origin = { page: 'explore', href: '/explore' };

/** The URL of the page before this one: the Navigation API where it exists, else the referrer. */
function previousUrl(): string | null {
  try {
    const navigation = (
      window as unknown as {
        navigation?: { entries(): { url: string | null }[]; currentEntry: { index: number } };
      }
    ).navigation;
    if (navigation) {
      const index = navigation.currentEntry.index;
      const previous = navigation.entries()[index - 1];
      if (previous?.url) return previous.url;
      if (index === 0) return document.referrer || null;
    }
  } catch {
    // Fall through to the referrer.
  }
  return document.referrer || null;
}

/** Maps the previous URL to a known page of the app; anything else (other site, this page) is null. */
export function originFrom(url: string | null, current: string): Origin | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.origin !== current) return null;
  const path = parsed.pathname.replace(/^\/(ro|en)(?=\/|$)/, '') || '/';
  const first = path.split('/')[1] ?? '';
  const href = `${path}${parsed.search}`;
  if (path === '/') return { page: 'home', href: '/' };
  if (first === 'trails') {
    const slug = path.split('/')[2];
    return slug ? { page: 'trail', href } : null;
  }
  const page = PAGES.find((item) => item === first);
  return page ? { page, href } : null;
}

/**
 * Back to the page that brought the visitor here, named (Explore, Search, Saved…), at the top of
 * the page; Explore when there is no known page before this one (#729).
 */
export function BackLink() {
  const t = useTranslations('trail-page');
  const [origin, setOrigin] = useState<Origin>(FALLBACK);
  useEffect(() => {
    const found = originFrom(previousUrl(), window.location.origin);
    // Opening the same trail again (reload) is not an origin.
    if (found && found.page !== 'trail') setOrigin(found);
    else if (found && !window.location.pathname.endsWith(found.href)) setOrigin(found);
  }, []);
  return (
    <Link
      href={origin.href}
      className="mt-press inline-flex min-h-11 w-fit items-center gap-1 rounded-control px-2 text-sm font-semibold text-text underline-offset-4 hover:bg-surface-muted hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 18l-6-6 6-6" />
      </svg>
      {t('header.backTo', { page: t(`header.pages.${origin.page}`) })}
    </Link>
  );
}
