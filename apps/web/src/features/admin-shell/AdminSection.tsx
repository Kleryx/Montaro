'use client';

import { Callout, EmptyState } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';

import { useAdminAccess } from './AdminAccess';
import { MenuIcon } from './icons';
import { canAccess, entryForPath, type MenuEntry, visibleMenu } from './menu';
import { AdminPageHeader } from './ui';

/** Opens a section only for the roles its menu entry allows. */
export function AdminSection({ path, children }: { path: string; children: ReactNode }) {
  const t = useTranslations('admin');
  const { roles } = useAdminAccess();
  if (!canAccess(path, roles)) {
    return (
      <Callout variant="warning" title={t('access.forbiddenTitle')}>
        {t('access.forbiddenSection')}
      </Callout>
    );
  }
  return <>{children}</>;
}

/** A page whose section is built in another issue. */
export function ComingSoonSection({ path }: { path: string }) {
  const t = useTranslations('admin');
  const common = useTranslations('common');
  const entry = entryForPath(path);
  return (
    <AdminSection path={path}>
      <EmptyState
        title={entry ? t(`nav.${entry.key}`) : t('nav.home')}
        description={common('states.comingSoon')}
        headingLevel={1}
      />
    </AdminSection>
  );
}

const TILE =
  'mt-ease flex min-h-11 items-center gap-3 rounded-card border border-border bg-surface p-4 font-semibold text-text shadow-card hover:border-border-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

function Tile({ entry }: { entry: MenuEntry }) {
  const t = useTranslations('admin');
  return (
    <Link href={`/admin/${entry.path}`} className={TILE}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
        <MenuIcon name={entry.key} />
      </span>
      <span className="min-w-0 break-words">{t(`nav.${entry.key}`)}</span>
    </Link>
  );
}

/** The `trails` page: an index with links to its sub-sections. */
export function TrailsIndex() {
  const t = useTranslations('admin');
  const { roles } = useAdminAccess();
  const children = visibleMenu(roles).find((entry) => entry.key === 'trails')?.children ?? [];
  return (
    <AdminSection path="trails">
      <AdminPageHeader title={t('nav.trails')} />
      <ul className="grid gap-3 sm:grid-cols-2">
        {children.map((child) => (
          <li key={child.key}>
            <Tile entry={child} />
          </li>
        ))}
      </ul>
    </AdminSection>
  );
}

/** The `/admin` landing page: links to every section the user may open. */
export function AdminHome() {
  const t = useTranslations('admin');
  const { roles } = useAdminAccess();
  return (
    <section>
      <AdminPageHeader title={t('home.title')} description={t('home.intro')} />
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visibleMenu(roles).map((entry) => (
          <li key={entry.key}>
            <Tile entry={entry} />
          </li>
        ))}
      </ul>
    </section>
  );
}
