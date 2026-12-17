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

/** A group of controls of the page, in the left menu (#1471). */
export function MenuPanel({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="community-card flex flex-col gap-2 p-3 md:rounded-xl md:p-1.5">
      {title ? (
        <p aria-hidden="true" className="px-1 text-xs font-medium text-text-muted md:px-2.5 md:pt-2">
          {title}
        </p>
      ) : null}
      {children}
    </div>
  );
}

/** One choice out of a few, as entries of the left menu; on a phone they are a wrapping row. */
export function MenuOptions<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string; icon: IconName }[];
}) {
  return (
    <MenuPanel title={label}>
      <ul aria-label={label} className="flex flex-wrap gap-2 md:flex-col md:gap-0.5">
        {options.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              aria-pressed={option.value === value}
              onClick={() => onChange(option.value)}
              className={cn(menuEntryClass, 'cursor-pointer', option.value === value ? CURRENT : IDLE)}
            >
              <Icon name={option.icon} className="size-[18px]" />
              {option.label}
            </button>
          </li>
        ))}
      </ul>
    </MenuPanel>
  );
}

/**
 * Every community page: the menu of the community on the left, the page on its right. On a phone
 * the menu is a row of pills above the page; then come the header, the controls and the page.
 */
export function CommunityShell({
  menuClassName,
  header,
  controls,
  children,
}: {
  menuClassName?: string;
  /** The title of the page, when the page has controls: on a phone it sits above them. */
  header?: ReactNode;
  /** What the person can choose or do on this page; under the menu on the left. */
  controls?: ReactNode;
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
      {/* On a phone the two columns dissolve, so `order` can put the header above the controls. */}
      <div className="max-md:contents md:w-60 md:shrink-0 md:pt-8">
        <div className="max-md:contents md:sticky md:top-20 md:-mx-3 md:flex md:max-h-[calc(100dvh-6rem)] md:flex-col md:gap-3 md:overflow-y-auto md:px-3 md:pb-4">
          <nav
            aria-label={t('menuLabel')}
            className={cn(
              'px-3 pt-5 sm:px-4 md:rounded-xl md:border md:border-border/60 md:bg-surface md:p-1.5 md:shadow-[0_16px_40px_-12px_rgba(22,31,19,0.18),0_2px_6px_rgba(22,31,19,0.06)]',
              menuClassName,
            )}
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
          {controls ? (
            <section
              aria-label={t('controlsLabel')}
              className="order-2 flex flex-col gap-3 px-3 pt-5 sm:px-4 md:p-0"
            >
              {controls}
            </section>
          ) : null}
        </div>
      </div>
      <div className="min-w-0 max-md:contents md:flex-1">
        {header ? <div className="order-1 px-3 pt-5 sm:px-4 md:pt-8">{header}</div> : null}
        <div className="order-3 min-w-0">{children}</div>
      </div>
    </div>
  );
}
