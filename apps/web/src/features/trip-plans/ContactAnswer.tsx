'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { ApiError } from '@/lib/api';

import { answerContact } from './client';

/** Public page where the contact person accepts or declines the role, from the e-mail link. */
export function ContactAnswer({
  answer,
  token,
}: {
  answer: 'confirm' | 'decline';
  token: string | null;
}) {
  const t = useTranslations('trip-plans');
  const send = useMutation({ mutationFn: () => answerContact(answer, token ?? '') });

  let problem: string | null = null;
  if (!token) problem = t('contact.invalid');
  else if (send.error instanceof ApiError) {
    problem =
      send.error.code === 'token_expired'
        ? t('contact.expired')
        : send.error.code === 'invalid_token'
          ? t('contact.invalid')
          : t('contact.failed');
  } else if (send.error) problem = t('contact.failed');

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4 py-6">
      <h1 className="text-2xl font-bold">{t(`contact.${answer}.title`)}</h1>
      {send.isSuccess ? (
        <p role="status" className="font-medium">
          {t(`contact.${answer}.done`)}
        </p>
      ) : (
        <>
          <p>{t(`contact.${answer}.text`)}</p>
          {problem ? <Callout variant="critical" title={problem} /> : null}
          {token &&
          !(
            send.error instanceof ApiError &&
            send.error.status >= 400 &&
            send.error.status < 500
          ) ? (
            <Button onClick={() => send.mutate()} disabled={send.isPending}>
              {t(`contact.${answer}.button`)}
            </Button>
          ) : null}
        </>
      )}
      <p className="text-sm text-text-muted">{t('contact.noEmergencyService')}</p>
    </section>
  );
}
