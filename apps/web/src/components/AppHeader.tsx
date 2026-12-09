'use client';

import type { ThemePreference } from '@montaro/tokens';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Link, usePathname } from '@/i18n/navigation';
import { markInAppNavigation } from '@/features/landing/LegacyMapHash';

import './app-header.css';
import { ExploreActions } from './ExploreActions';
import { HeaderActions } from './HeaderActions';
import { isActive, NAV_ITEMS } from './nav-items';

/** Height of the bar (`h-14`): the landing hero is under it until its bottom passes this line. */
const BAR_HEIGHT_PX = 56;

/**
 * On the landing page the bar is transparent, with white text, while it lies over the hero photo
 * (#660); once the hero is scrolled past it is opaque, as on every other page.
 */
function useOverLandingHero(landing: boolean): boolean {
  const [over, setOver] = useState(landing);
  useEffect(() => {
    if (!landing) {
      setOver(false);
      return;
    }
    const update = () => {
      const hero = document.getElementById('landing-hero');
      setOver(hero !== null && hero.getBoundingClientRect().bottom > BAR_HEIGHT_PX);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [landing]);
  return over;
}

export function AppHeader({ theme }: { theme: ThemePreference }) {
  const t = useTranslations('common');
  const pathname = usePathname();
  const explore = pathname === '/explore';
  // A pathname change means in-app navigation: the landing page must not read a leftover `#map=…`.
  const previousPath = useRef(pathname);
  if (previousPath.current !== pathname) {
    previousPath.current = pathname;
    markInAppNavigation();
  }
  const clear = useOverLandingHero(pathname === '/');
  // The bar is always on top from 768 px, Explore included: there it is fixed and the full-screen
  // map starts under it (`APP_HEADER_HEIGHT`). On phones Explore keeps only the floating actions.
  // Between 768 and 1024 px the gaps and link padding are tighter so the bar fits (#659).
  return (
    <>
      {explore ? (
        <div className="md:hidden">
          <ExploreActions theme={theme} />
        </div>
      ) : null}
      <header
        className={`z-30 h-14 border-b transition-colors duration-200 motion-reduce:transition-none ${
          clear
            ? 'border-transparent bg-transparent text-white [&_nav_a:hover]:bg-white/15 [&_button:hover]:bg-white/15'
            : 'border-border bg-surface text-text'
        } ${explore ? 'fixed inset-x-0 top-0 hidden md:block' : 'sticky top-0'}`}
      >
      <a
        href="#continut"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-brand focus:px-3 focus:py-2 focus:text-on-brand"
      >
        {t('app.skipToContent')}
      </a>
      <div
        className={`mx-auto flex h-full items-center gap-3 px-4 lg:gap-6 ${explore ? '' : 'max-w-7xl'}`}
      >
        <Link href="/" className="flex min-h-11 items-center rounded-control text-xl font-bold tracking-[-0.02em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">
          {t('app.name')}
        </Link>
        <nav aria-label={t('nav.main')} className="hidden min-w-0 flex-1 md:block">
          <ul className="flex lg:gap-1">
            {NAV_ITEMS.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? 'page' : undefined}
                  className="flex min-h-11 items-center whitespace-nowrap rounded-control px-2 hover:bg-surface-muted lg:px-3 aria-[current=page]:bg-brand aria-[current=page]:font-semibold aria-[current=page]:text-on-brand"
                >
                  {t(`nav.${item.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto shrink-0">
          <HeaderActions theme={theme} />
        </div>
      </div>
      </header>
    </>
  );
}
