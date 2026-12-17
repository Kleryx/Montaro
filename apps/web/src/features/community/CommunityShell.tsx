'use client';

import { cn } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link, usePathname } from '@/i18n/navigation';

import { Icon, type IconName } from './ui';

/** The look of an entry in the left menu, the same as in the account and administration menus. */
const menuEntryClass =
  'mt-ease flex min-h-11 w-full items-center gap-2.5 rounded-full border px-3.5 text-left text-sm font-medium text-text select-none hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand md:rounded-lg md:border-0 md:px-2.5';
const CURRENT = 'border-brand bg-brand/10 font-semibold text-brand hover:bg-brand/15';
const IDLE = 'border-border bg-surface md:bg-transparent';

/**
 * Every community page: the menu of the community on the left, the page on its right. On a phone
 * the menu is a row of pills above the page.
 */
export function CommunityShell({
  menuClassName,
  children,
}: {
  menuClassName?: string;
  children: ReactNode;
}) {
  const t = useTranslations('community');
  const friends = useTranslations('community-friends');
  const messages = useTranslations('community-messages');
  const pathname = usePathname();
  const entries: { href: string; label: string; icon: IconName }[] = [
    { href: '/community', label: t('title'), icon: 'mountain' },
    { href: '/community/friends', label: friends('title'), icon: 'people' },
    { href: '/community/messages', label: messages('title'), icon: 'chat' },
  ];
  return (
    <div className="mx-auto flex w-full max-w-page-wide flex-col md:flex-row md:gap-2">
      <aside className={cn('px-3 pt-5 sm:px-4 md:w-60 md:shrink-0 md:px-0 md:pt-8', menuClassName)}>
        <nav
          aria-label={t('menuLabel')}
          className="md:sticky md:top-20 md:rounded-xl md:border md:border-border/60 md:bg-surface md:p-1.5 md:shadow-[0_16px_40px_-12px_rgba(22,31,19,0.18),0_2px_6px_rgba(22,31,19,0.06)]"
        >
          <ul className="flex flex-wrap gap-2 md:flex-col md:gap-0.5">
            {entries.map((entry) => {
              // A post or a profile belongs to no entry; an open chat belongs to the messages.
              const current =
                pathname === entry.href ||
                (entry.href !== '/community' && pathname.startsWith(`${entry.href}/`));
              return (
                <li key={entry.href}>
                  <Link
                    href={entry.href}
                    aria-current={current ? 'page' : undefined}
                    className={cn(menuEntryClass, current ? CURRENT : IDLE)}
                  >
                    {/* Without icons the three entries fit on one row of a phone. */}
                    <Icon name={entry.icon} className="size-[18px] max-sm:hidden" />
                    {entry.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
