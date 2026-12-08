'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { EXPLORE_PANEL_OFFSET, glassToneClass, useGlassTone } from './glass';
import { isActive, NAV_ITEMS } from './nav-items';

export function BottomNav() {
  const t = useTranslations('common');
  const pathname = usePathname();
  const tone = useGlassTone();

  // Explore: a 62 px clear-glass bar floating over the map, at every width; the current page is
  // the "selected" pill inside it.
  if (pathname === '/') {
    return (
      // While a modal (the filters) is open, Radix hides this bar from assistive tech; it is hidden
      // from view too, so it does not cover the bottom of that panel.
      <div
        className={`pointer-events-none fixed inset-x-[22px] bottom-[calc(28px+env(safe-area-inset-bottom))] z-40 flex justify-center data-[aria-hidden=true]:hidden ${EXPLORE_PANEL_OFFSET} md:right-4`}
      >
        <nav
          aria-label={t('nav.main')}
          data-testid="bottom-nav"
          data-glass-variant="control"
          className={`${glassToneClass(tone)} pointer-events-auto h-[62px] w-full rounded-full px-1.5 md:w-auto`}
        >
          <ul className="flex h-full items-center justify-between gap-1">
            {NAV_ITEMS.map((item) => (
              <li key={item.key} className="flex-1 md:flex-none">
                <Link
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? 'page' : undefined}
                  className="mt-press mt-glass-item flex min-h-12 min-w-11 flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[11px] font-medium aria-[current=page]:font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:px-4"
                >
                  {item.icon}
                  <span>{t(`nav.${item.key}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    );
  }

  return (
    <nav
      aria-label={t('nav.main')}
      data-testid="bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface text-text pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {NAV_ITEMS.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={isActive(pathname, item.href) ? 'page' : undefined}
              className="mt-press mx-1 my-1 flex min-h-12 min-w-11 flex-col items-center justify-center gap-0.5 rounded-full text-xs aria-[current=page]:bg-brand aria-[current=page]:font-semibold aria-[current=page]:text-on-brand"
            >
              {item.icon}
              <span>{t(`nav.${item.key}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
