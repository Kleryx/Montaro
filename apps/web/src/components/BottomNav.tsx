'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { isActive, NAV_ITEMS } from './nav-items';

export function BottomNav() {
  const t = useTranslations('common');
  const pathname = usePathname();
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
