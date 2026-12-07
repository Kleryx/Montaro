'use client';

import { Button } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { resendVerification } from './client';
import { RESEND_DELAY_SECONDS } from './constants';
import { useAuthErrorMessage } from './use-auth-error';

/** "Resend the e-mail": enabled after `delaySeconds`, then again after each send. */
export function ResendButton({
  email,
  delaySeconds = 0,
}: {
  email: string;
  delaySeconds?: number;
}) {
  const t = useTranslations('auth');
  const describe = useAuthErrorMessage();
  const [remaining, setRemaining] = useState(delaySeconds);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  async function send() {
    setPending(true);
    setStatus(null);
    try {
      await resendVerification(email);
      setStatus({ kind: 'ok', text: t('verify.resent') });
      setRemaining(RESEND_DELAY_SECONDS);
    } catch (error) {
      setStatus({ kind: 'error', text: describe(error).message });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="secondary" onClick={() => void send()} disabled={pending || remaining > 0}>
        {remaining > 0 ? t('verify.resendIn', { seconds: remaining }) : t('verify.resend')}
      </Button>
      <p role="status" className={status?.kind === 'error' ? 'font-medium text-critical-text' : ''}>
        {status?.text}
      </p>
    </div>
  );
}
