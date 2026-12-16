'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { activeShortcut, NAV_ITEMS, startNavigation, useNavPathname } from './nav-items';

export function BottomNav() {
  const t = useTranslations('common');
  const pathname = usePathname();
  // The tapped item is marked at once, before the new page has loaded (#1292).
  const navPathname = useNavPathname();

  // Phones only: from 768 px the main navigation is in the top bar, Explore included (#635).
  return (
    // While a modal (the filters) is open, Radix hides this bar from assistive tech; it is hidden
    // from view too, so it does not cover the bottom of that panel.
    <nav
      aria-label={t('nav.main')}
      data-testid="bottom-nav"
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] text-text shadow-raised data-[aria-hidden=true]:hidden md:hidden`}
    >
      <ul className="grid grid-cols-6 md:flex">
        {NAV_ITEMS.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={activeShortcut(navPathname, item) ? 'page' : undefined}
              onClick={(event) => startNavigation(item.href, pathname, event)}
              className="mt-press flex min-h-14 min-w-11 flex-col items-center justify-center gap-0.5 px-2 text-xs text-text-muted aria-[current=page]:font-bold aria-[current=page]:text-text aria-[current=page]:shadow-[inset_0_3px_0_var(--color-brand)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus md:px-4"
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
