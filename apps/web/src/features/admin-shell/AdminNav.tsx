'use client';

import { cn } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/i18n/navigation';

import { type MenuEntry, visibleMenu } from './menu';

function EntryLink({ entry, current }: { entry: MenuEntry; current: string }) {
  const t = useTranslations('admin');
  const href = `/admin/${entry.path}`;
  const active = current === href;
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex min-h-11 items-center rounded-md border-l-4 px-3 hover:bg-surface-muted',
        active ? 'border-brand bg-surface-muted font-semibold' : 'border-transparent',
      )}
    >
      {t(`nav.${entry.key}`)}
    </Link>
  );
}

/** The administration menu, with only the sections these roles may open. */
export function AdminNav({ roles }: { roles: readonly string[] }) {
  const t = useTranslations('admin');
  const current = usePathname();
  return (
    <nav aria-label={t('nav.label')}>
      <ul className="space-y-1">
        <li>
          <Link
            href="/admin"
            aria-current={current === '/admin' ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center rounded-md border-l-4 px-3 hover:bg-surface-muted',
              current === '/admin' ? 'border-brand bg-surface-muted font-semibold' : 'border-transparent',
            )}
          >
            {t('nav.home')}
          </Link>
        </li>
        {visibleMenu(roles).map((entry) => (
          <li key={entry.key}>
            <EntryLink entry={entry} current={current} />
            {entry.children && entry.children.length > 0 ? (
              <ul className="mt-1 ml-4 space-y-1">
                {entry.children.map((child) => (
                  <li key={child.key}>
                    <EntryLink entry={child} current={current} />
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
