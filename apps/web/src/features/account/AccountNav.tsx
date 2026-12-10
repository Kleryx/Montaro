'use client';

import { cn } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { ACCOUNT_MENU, activeEntry } from './menu';

/**
 * Account menu, in the look of the app's menus: a panel with rounded entries on desktop, a
 * wrapping row of pills on mobile. The current page is marked by a green tint and a bold label.
 */
export function AccountNav() {
  const t = useTranslations('account');
  const active = activeEntry(usePathname());
  return (
    <nav
      aria-label={t('nav.label')}
      className="md:rounded-xl md:border md:border-border/60 md:bg-surface md:p-1.5 md:shadow-[0_16px_40px_-12px_rgba(22,31,19,0.18),0_2px_6px_rgba(22,31,19,0.06)]"
    >
      <ul className="flex flex-wrap gap-2 md:flex-col md:gap-0.5">
        {ACCOUNT_MENU.map((entry) => {
          const current = entry.key === active;
          return (
            <li key={entry.key}>
              <Link
                href={entry.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'mt-ease flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium text-text select-none hover:bg-surface-muted md:rounded-lg md:border-0 md:px-2.5',
                  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
                  current
                    ? 'border-brand bg-brand/10 font-semibold text-brand hover:bg-brand/15'
                    : 'border-border bg-surface md:bg-transparent',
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
