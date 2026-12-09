'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { isActive, NAV_ITEMS } from './nav-items';

export function BottomNav() {
  const t = useTranslations('common');
  const pathname = usePathname();

  // Explore: the same white bar over the map; from 768 px it floats in the bottom-right corner, to
  // the right of the trail list.
  const explore = pathname === '/';
  return (
    // While a modal (the filters) is open, Radix hides this bar from assistive tech; it is hidden
    // from view too, so it does not cover the bottom of that panel.
    <nav
      aria-label={t('nav.main')}
      data-testid="bottom-nav"
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] text-text shadow-raised data-[aria-hidden=true]:hidden ${
        explore
          ? 'md:right-4 md:bottom-4 md:left-auto md:rounded-control md:border md:pb-0'
          : 'md:hidden'
      }`}
    >
      <ul className="grid grid-cols-5 md:flex">
        {NAV_ITEMS.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={isActive(pathname, item.href) ? 'page' : undefined}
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
