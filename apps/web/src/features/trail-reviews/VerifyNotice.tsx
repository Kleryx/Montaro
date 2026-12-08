'use client';

import { Button, Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { resendVerification } from '@/features/auth/client';

import { errorKey } from './form';

/** Shown when the API answers `403 email_not_verified`: explains it and offers to resend. */
export function VerifyNotice() {
  const t = useTranslations('trail-reviews');
  const emailId = useId();
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function resend() {
    setPending(true);
    setStatus(null);
    try {
      await resendVerification(email);
      setStatus({ ok: true, text: t('verify.sent') });
    } catch (error) {
      setStatus({ ok: false, text: t(`errors.${errorKey(error)}`) });
    } finally {
      setPending(false);
    }
  }

  return (
    <Callout variant="warning" title={t('errors.email_not_verified')}>
      <p>{t('verify.message')}</p>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void resend();
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor={emailId} className="text-sm font-medium">
            {t('verify.emailLabel')}
          </label>
          <input
            id={emailId}
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="min-h-11 rounded-md border border-border-strong bg-surface px-3 text-text"
          />
        </div>
        <Button type="submit" variant="secondary" disabled={pending}>
          {t('verify.resend')}
        </Button>
      </form>
      <p
        role="status"
        className={status?.ok === false ? 'mt-2 font-medium text-critical-text' : 'mt-2'}
      >
        {status?.text}
      </p>
    </Callout>
  );
}
