'use client';

import { Callout, EmptyState } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';

import { useAdminAccess } from './AdminAccess';
import { canAccess, entryForPath, visibleMenu } from './menu';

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

/** The `trails` page: an index with links to its sub-sections. */
export function TrailsIndex() {
  const t = useTranslations('admin');
  const { roles } = useAdminAccess();
  const children = visibleMenu(roles).find((entry) => entry.key === 'trails')?.children ?? [];
  return (
    <AdminSection path="trails">
      <h1 className="text-2xl font-semibold">{t('nav.trails')}</h1>
      <ul className="mt-4 space-y-2">
        {children.map((child) => (
          <li key={child.key}>
            <Link
              href={`/admin/${child.path}`}
              className="flex min-h-11 items-center underline underline-offset-4"
            >
              {t(`nav.${child.key}`)}
            </Link>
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
      <h1 className="text-2xl font-semibold">{t('home.title')}</h1>
      <p className="mt-2 text-text-muted">{t('home.intro')}</p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {visibleMenu(roles).map((entry) => (
          <li key={entry.key}>
            <Link
              href={`/admin/${entry.path}`}
              className="flex min-h-11 items-center rounded-md border border-border-strong px-3 hover:bg-surface-muted"
            >
              {t(`nav.${entry.key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
