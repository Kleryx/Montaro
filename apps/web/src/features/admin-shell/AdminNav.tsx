'use client';

import { cn } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { MenuIcon } from './icons';
import { type MenuEntry, visibleMenu } from './menu';

const LINK =
  'mt-ease flex min-h-11 items-center gap-2.5 rounded-full border px-3.5 text-sm font-medium text-text select-none hover:bg-surface-muted md:rounded-lg md:border-0 md:px-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand';
const CURRENT = 'border-brand bg-brand/10 font-semibold text-brand hover:bg-brand/15';
const IDLE = 'border-border bg-surface md:bg-transparent';

function EntryLink({
  entry,
  current,
  nested = false,
}: {
  entry: MenuEntry;
  current: string;
  nested?: boolean;
}) {
  const t = useTranslations('admin');
  const href = `/admin/${entry.path}`;
  const active = current === href;
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(LINK, nested && 'md:min-h-10 md:pl-9', active ? CURRENT : IDLE)}
    >
      {nested ? null : <MenuIcon name={entry.key} />}
      <span className="min-w-0 break-words">{t(`nav.${entry.key}`)}</span>
    </Link>
  );
}

/** The administration menu, with only the sections these roles may open. */
export function AdminNav({ roles }: { roles: readonly string[] }) {
  const t = useTranslations('admin');
  const current = usePathname();
  const home = current === '/admin';
  return (
    <nav
      aria-label={t('nav.label')}
      className="md:sticky md:top-20 md:max-h-[calc(100vh-6rem)] md:overflow-y-auto md:rounded-xl md:border md:border-border/60 md:bg-surface md:p-1.5 md:shadow-[0_16px_40px_-12px_rgba(22,31,19,0.18),0_2px_6px_rgba(22,31,19,0.06)]"
    >
      <ul className="flex flex-wrap gap-2 md:flex-col md:gap-0.5">
        <li>
          <Link
            href="/admin"
            aria-current={home ? 'page' : undefined}
            className={cn(LINK, home ? CURRENT : IDLE)}
          >
            <MenuIcon name="home" />
            {t('nav.home')}
          </Link>
        </li>
        {visibleMenu(roles).map((entry) => (
          <li key={entry.key} className="contents md:block">
            <EntryLink entry={entry} current={current} />
            {entry.children && entry.children.length > 0 ? (
              <ul className="contents md:mt-0.5 md:block md:space-y-0.5">
                {entry.children.map((child) => (
                  <li key={child.key}>
                    <EntryLink entry={child} current={current} nested />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </nav>
  );
}
