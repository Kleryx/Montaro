'use client';

import { Button, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';

import { AuthShell } from './AuthShell';
import { resetPassword } from './client';
import { FormAlert } from './FormAlert';
import { fieldErrors, resetSchema } from './schemas';
import { useAuthErrorMessage } from './use-auth-error';

export function ResetForm({ token }: { token: string | null }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const describe = useAuthErrorMessage();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (!token) {
    return (
      <AuthShell title={t('reset.title')}>
        <FormAlert title={t('errors.invalid_token')} />
        <Link href="/forgot-password" className="underline">
          {t('reset.requestNew')}
        </Link>
      </AuthShell>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = resetSchema.safeParse({ password });
    setError(fieldErrors<'password'>(parsed).password);
    setAlert(null);
    if (!parsed.success || !token) return;
    setPending(true);
    try {
      await resetPassword(token, parsed.data.password);
      setDone(true);
    } catch (failure) {
      setAlert(describe(failure).message);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <AuthShell title={t('reset.doneTitle')} intro={t('reset.done')}>
        <Button onClick={() => router.replace('/login')}>{t('reset.goToLogin')}</Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t('reset.title')} intro={t('reset.intro')}>
      {alert ? (
        <FormAlert title={alert}>
          <Link href="/forgot-password" className="underline">
            {t('reset.requestNew')}
          </Link>
        </FormAlert>
      ) : null}
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
        <Input
          label={t('fields.newPassword')}
          type="password"
          autoComplete="new-password"
          hint={t('fields.passwordHint')}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={error ? t(`validation.${error}`) : undefined}
        />
        <Button type="submit" disabled={pending}>
          {pending ? t('reset.submitting') : t('reset.submit')}
        </Button>
      </form>
    </AuthShell>
  );
}
