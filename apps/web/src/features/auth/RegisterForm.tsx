'use client';

import { Button, Input } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { Link } from '@/i18n/navigation';

import { AuthShell } from './AuthShell';
import { register } from './client';
import { FormAlert } from './FormAlert';
import { OAuthButtons } from './OAuthButtons';
import { ResendButton } from './ResendButton';
import { TermsCheckbox } from './TermsCheckbox';
import { RESEND_DELAY_SECONDS } from './constants';
import { fieldErrors, registerSchema } from './schemas';
import { safeNext } from './next';
import { useAuthErrorMessage } from './use-auth-error';

type Field = 'display_name' | 'email' | 'password' | 'accepted_terms';

export function RegisterForm({ next }: { next?: string | null }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const describe = useAuthErrorMessage();
  const target = safeNext(next);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = registerSchema.safeParse({
      display_name: name,
      email,
      password,
      accepted_terms: accepted,
    });
    setErrors(fieldErrors<Field>(parsed));
    setAlert(null);
    if (!parsed.success) return;
    setPending(true);
    try {
      await register({
        email: parsed.data.email,
        password: parsed.data.password,
        display_name: parsed.data.display_name,
        locale: locale === 'en' ? 'en' : 'ro',
      });
      setSentTo(parsed.data.email);
    } catch (error) {
      setAlert(describe(error).message);
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <AuthShell title={t('verify.title')} intro={t('verify.sent', { email: sentTo })}>
        <ResendButton email={sentTo} delaySeconds={RESEND_DELAY_SECONDS} />
        <p className="text-sm text-text-muted">{t('verify.hint')}</p>
      </AuthShell>
    );
  }

  const message = (key?: string) => (key ? t(`validation.${key}`) : undefined);

  return (
    <AuthShell title={t('register.title')} intro={t('register.intro')}>
      {alert ? <FormAlert title={alert} /> : null}
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
        <Input
          label={t('fields.displayName')}
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={message(errors.display_name)}
        />
        <Input
          label={t('fields.email')}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={message(errors.email)}
        />
        <Input
          label={t('fields.password')}
          type="password"
          autoComplete="new-password"
          hint={t('fields.passwordHint')}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={message(errors.password)}
        />
        <TermsCheckbox
          label={t.rich('register.terms', {
            terms: (chunks) => (
              <Link href="/legal/terms" className="underline">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href="/legal/privacy" className="underline">
                {chunks}
              </Link>
            ),
          })}
          checked={accepted}
          onChange={setAccepted}
          error={message(errors.accepted_terms)}
        />
        <Button type="submit" disabled={pending}>
          {pending ? t('register.submitting') : t('register.submit')}
        </Button>
      </form>
      <OAuthButtons next={target} />
      <p className="text-sm">
        {t('register.haveAccount')}{' '}
        <Link href="/login" className="underline">
          {t('register.login')}
        </Link>
      </p>
    </AuthShell>
  );
}
