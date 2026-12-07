'use client';

import { Button, Input } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';

import { MfaStep } from '../account-2fa/MfaStep';
import { AuthShell } from './AuthShell';
import { login, meQueryKey } from './client';
import { FormAlert } from './FormAlert';
import { OAuthButtons } from './OAuthButtons';
import { ResendButton } from './ResendButton';
import { fieldErrors, loginSchema, type Me } from './schemas';
import { safeNext } from './next';
import { useAuthErrorMessage } from './use-auth-error';

const OAUTH_ERRORS = new Set([
  'oauth_state_invalid',
  'oauth_token_invalid',
  'provider_not_configured',
  'oauth_email_missing',
]);

export function LoginForm({
  next,
  oauthError,
}: {
  next?: string | null;
  oauthError?: string | null;
}) {
  const t = useTranslations('auth');
  const router = useRouter();
  const queryClient = useQueryClient();
  const describe = useAuthErrorMessage();
  const target = safeNext(next);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [alert, setAlert] = useState<{ message: string; offerResend: boolean } | null>(
    oauthError && OAUTH_ERRORS.has(oauthError)
      ? { message: t(`oauthErrors.${oauthError}`), offerResend: false }
      : null,
  );
  const [pending, setPending] = useState(false);
  // Set when the password was right but the account asks for a second step.
  const [mfaToken, setMfaToken] = useState<string | null>(null);

  async function finish(user: Me) {
    queryClient.setQueryData(meQueryKey, user);
    await queryClient.invalidateQueries({ queryKey: ['session'] });
    router.replace(target);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = loginSchema.safeParse({ email, password });
    const found = fieldErrors<'email' | 'password'>(parsed);
    setErrors(found);
    setAlert(null);
    if (!parsed.success) return;
    setPending(true);
    try {
      const result = await login(parsed.data.email, parsed.data.password);
      if ('mfa_required' in result) {
        setMfaToken(result.mfa_token);
        setPending(false);
        return;
      }
      await finish(result.user);
    } catch (error) {
      setAlert(describe(error));
      setPending(false);
    }
  }

  const message = (key?: string) => (key ? t(`validation.${key}`) : undefined);

  if (mfaToken) {
    return (
      <MfaStep
        mfaToken={mfaToken}
        onSuccess={finish}
        onBack={() => {
          setMfaToken(null);
          setPassword('');
        }}
      />
    );
  }

  return (
    <AuthShell title={t('login.title')} intro={t('login.intro')}>
      {alert ? (
        <FormAlert title={alert.message}>
          {alert.offerResend ? <ResendButton email={email.trim()} /> : null}
        </FormAlert>
      ) : null}
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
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
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={message(errors.password)}
        />
        <Button type="submit" disabled={pending}>
          {pending ? t('login.submitting') : t('login.submit')}
        </Button>
      </form>
      <p className="text-sm">
        <Link href="/forgot-password" className="underline">
          {t('login.forgot')}
        </Link>
      </p>
      <OAuthButtons next={target} />
      <p className="text-sm">
        {t('login.noAccount')}{' '}
        <Link href="/register" className="underline">
          {t('login.register')}
        </Link>
      </p>
    </AuthShell>
  );
}
