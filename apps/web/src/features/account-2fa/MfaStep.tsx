'use client';

import { Button, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';

import { ApiError } from '@/lib/api';

import { AuthShell } from '../auth/AuthShell';
import { loginMfa } from '../auth/client';
import { FormAlert } from '../auth/FormAlert';
import type { Me } from '../auth/schemas';
import { errorKey, retryMinutes } from './errors';

/** Second step of the login: the code of the authenticator app or a recovery code. */
export function MfaStep({
  mfaToken,
  onSuccess,
  onBack,
}: {
  mfaToken: string;
  onSuccess: (user: Me) => void | Promise<void>;
  onBack: () => void;
}) {
  const t = useTranslations('account-2fa');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAlert(null);
    if (!code.trim()) {
      setError(t('validation.code_required'));
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      const { user } = await loginMfa(mfaToken, code.trim());
      await onSuccess(user);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'invalid_mfa_token') {
        setAlert(t('mfa.errors.invalid_mfa_token'));
      } else {
        setAlert(t(`errors.${errorKey(failure)}`, { n: retryMinutes(failure) }));
      }
      setPending(false);
    }
  }

  return (
    <AuthShell title={t('mfa.title')} intro={t('mfa.intro')}>
      {alert ? <FormAlert title={alert} /> : null}
      <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
        <Input
          label={t('mfa.code')}
          hint={t('mfa.hint')}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={error}
          autoComplete="one-time-code"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <Button type="submit" disabled={pending}>
          {pending ? t('mfa.submitting') : t('mfa.submit')}
        </Button>
      </form>
      <p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center text-sm underline"
        >
          {t('mfa.back')}
        </button>
      </p>
    </AuthShell>
  );
}
