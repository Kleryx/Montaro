'use client';

import type { ThemePreference } from '@montaro/tokens';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import './app-header.css';
import { ExploreActions } from './ExploreActions';
import { HeaderActions } from './HeaderActions';
import { isActive, NAV_ITEMS } from './nav-items';

export function AppHeader({ theme }: { theme: ThemePreference }) {
  const t = useTranslations('common');
  const pathname = usePathname();
  const explore = pathname === '/explore';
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
        className={`z-30 h-14 border-b border-border bg-surface text-text ${
          explore ? 'fixed inset-x-0 top-0 hidden md:block' : 'sticky top-0'
        }`}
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
        <Link href="/" className="flex min-h-11 items-center text-xl font-bold tracking-[-0.02em]">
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
