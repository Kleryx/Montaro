'use client';

import { Callout, Skeleton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { AdminAccessContext } from './AdminAccess';
import { AdminNav } from './AdminNav';
import { hasAdminAccess } from './menu';
import { useAdminMe } from './session';

/** Anonymous visitors go to the log-in page; users without an admin role see a refusal. */
export function AdminGate({ children }: { children: ReactNode }) {
  const t = useTranslations('admin');
  const router = useRouter();
  const pathname = usePathname();
  const me = useAdminMe();
  const anonymous = me.isSuccess && me.data === null;

  useEffect(() => {
    if (anonymous) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [anonymous, router, pathname]);

  if (me.isPending) return <Skeleton className="m-6 h-40" label={t('access.loading')} />;
  if (me.isError) {
    const detail = me.error instanceof ApiError ? me.error.message : undefined;
    return (
      <div className="mx-auto max-w-page-narrow p-6">
        <Callout variant="critical" title={t('access.error')}>
          {detail}
        </Callout>
      </div>
    );
  }
  if (me.data === null) return <p className="p-6">{t('access.redirecting')}</p>;

  const roles = me.data.roles.map((entry) => entry.role);
  if (!hasAdminAccess(roles)) {
    return (
      <div className="mx-auto max-w-page-narrow p-6">
        <Callout variant="warning" title={t('access.forbiddenTitle')}>
          {t('access.forbiddenBody')}
        </Callout>
      </div>
    );
  }

  return (
    <AdminAccessContext.Provider value={{ userId: me.data.id, roles }}>
      <div className="mx-auto flex max-w-page-wide flex-col gap-6 p-4 md:flex-row md:p-6">
        <aside className="md:w-64 md:shrink-0 md:self-start">
          <AdminNav roles={roles} />
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </AdminAccessContext.Provider>
  );
}
