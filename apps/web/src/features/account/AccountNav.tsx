'use client';

import { cn } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { ACCOUNT_MENU, activeEntry } from './menu';

/** Account menu: a vertical list on desktop, a wrapping list of links on mobile. */
export function AccountNav() {
  const t = useTranslations('account');
  const active = activeEntry(usePathname());
  return (
    <nav aria-label={t('nav.label')}>
      <ul className="flex flex-wrap gap-2 md:flex-col md:gap-1">
        {ACCOUNT_MENU.map((entry) => {
          const current = entry.key === active;
          return (
            <li key={entry.key}>
              <Link
                href={entry.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center rounded-md border px-3 hover:bg-surface-muted md:border-0 md:border-l-4',
                  current
                    ? 'border-brand bg-surface-muted font-semibold'
                    : 'border-border md:border-transparent',
                )}
              >
                {t(`nav.${entry.key}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
