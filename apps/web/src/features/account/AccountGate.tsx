'use client';

import { Callout, Skeleton } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { AccountNav } from './AccountNav';
import { accountMeKey, fetchAccountMe } from './client';

async function fetchOrAnonymous(signal?: AbortSignal) {
  try {
    return await fetchAccountMe(signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** The logged-in user, or `null` for an anonymous visitor. */
export function useAccountMe() {
  return useQuery({ queryKey: accountMeKey, queryFn: ({ signal }) => fetchOrAnonymous(signal) });
}

/** Anonymous visitors go to the log-in page and come back here afterwards. */
export function AccountGate({ children }: { children: ReactNode }) {
  const t = useTranslations('account');
  const router = useRouter();
  const pathname = usePathname();
  const me = useAccountMe();
  const anonymous = me.isSuccess && me.data === null;

  useEffect(() => {
    if (anonymous) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [anonymous, router, pathname]);

  if (me.isPending) return <Skeleton className="m-6 h-40" label={t('access.loading')} />;
  if (me.isError) {
    return (
      <div className="mx-auto max-w-page-narrow p-6">
        <Callout variant="critical" title={t('access.error')}>
          {t('errors.generic')}
        </Callout>
      </div>
    );
  }
  if (me.data === null) return <p className="p-6">{t('access.redirecting')}</p>;

  return (
    <div className="mx-auto flex max-w-page-wide flex-col gap-6 p-4 md:flex-row md:p-6">
      <aside className="md:w-64 md:shrink-0">
        <AccountNav />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
