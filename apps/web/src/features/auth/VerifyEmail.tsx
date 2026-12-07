'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';

import { AuthShell } from './AuthShell';
import { meQueryKey, verifyEmail } from './client';
import { FormAlert } from './FormAlert';
import { safeNext } from './next';
import { useAuthErrorMessage } from './use-auth-error';

/** `/verify-email?token=`: sends the token once, then redirects to `next` (or home). */
export function VerifyEmail({ token, next }: { token: string | null; next?: string | null }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const queryClient = useQueryClient();
  const describe = useAuthErrorMessage();
  const started = useRef(false);
  const [failure, setFailure] = useState<string | null>(token ? null : t('errors.invalid_token'));

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    verifyEmail(token)
      .then(async ({ user }) => {
        queryClient.setQueryData(meQueryKey, user);
        await queryClient.invalidateQueries({ queryKey: ['session'] });
        router.replace(safeNext(next));
      })
      .catch((error: unknown) => setFailure(describe(error).message));
    // Runs once per token; `describe` and the router are stable enough for a one-shot call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (failure) {
    return (
      <AuthShell title={t('verify.failedTitle')}>
        <FormAlert title={failure} />
        <Link href="/login" className="underline">
          {t('verify.backToLogin')}
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t('verify.checking')}>
      <p role="status">{t('verify.checkingHint')}</p>
    </AuthShell>
  );
}
