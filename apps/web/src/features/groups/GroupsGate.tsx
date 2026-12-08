'use client';

import { Callout, Skeleton } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';

import { useRouter } from '@/i18n/navigation';
import { useSession } from '@/lib/session';

import { loginUrl } from './form';
import type { SessionUser } from '@/lib/session';

/** Group pages need a signed-in user: anonymous visitors go to log-in and come back to `next`. */
export function GroupsGate({
  next,
  children,
}: {
  /** Path (with query) to return to after signing in. */
  next: string;
  children: (user: SessionUser) => ReactNode;
}) {
  const t = useTranslations('groups');
  const router = useRouter();
  const { user, status, error } = useSession();

  useEffect(() => {
    if (status === 'anonymous' && !error) router.replace(loginUrl(next));
  }, [status, error, router, next]);

  if (status === 'loading') return <Skeleton className="m-6 h-40" label={t('access.loading')} />;
  if (status === 'anonymous') {
    return error ? (
      <Callout variant="critical" title={t('access.error')} />
    ) : (
      <p role="status">{t('access.redirecting')}</p>
    );
  }
  return <>{user ? children(user) : null}</>;
}
