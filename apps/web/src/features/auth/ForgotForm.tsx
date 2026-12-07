'use client';

import { Button, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { AuthShell } from './AuthShell';
import { forgotPassword } from './client';
import { FormAlert } from './FormAlert';
import { fieldErrors, forgotSchema } from './schemas';
import { useAuthErrorMessage } from './use-auth-error';

export function ForgotForm() {
  const t = useTranslations('auth');
  const describe = useAuthErrorMessage();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = forgotSchema.safeParse({ email });
    setError(fieldErrors<'email'>(parsed).email);
    setAlert(null);
    if (!parsed.success) return;
    setPending(true);
    try {
      await forgotPassword(parsed.data.email);
      setSent(true);
    } catch (failure) {
      setAlert(describe(failure).message);
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <AuthShell title={t('forgot.sentTitle')} intro={t('forgot.sent')}>
        <Link href="/login" className="underline">
          {t('forgot.backToLogin')}
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t('forgot.title')} intro={t('forgot.intro')}>
      {alert ? <FormAlert title={alert} /> : null}
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
        <Input
          label={t('fields.email')}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={error ? t(`validation.${error}`) : undefined}
        />
        <Button type="submit" disabled={pending}>
          {pending ? t('forgot.submitting') : t('forgot.submit')}
        </Button>
      </form>
      <Link href="/login" className="text-sm underline">
        {t('forgot.backToLogin')}
      </Link>
    </AuthShell>
  );
}
