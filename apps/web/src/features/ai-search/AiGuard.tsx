'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { type AiQuotaResponse, aiQuotaKey, fetchAiQuota, type Quota } from './api';
import { Turnstile } from './Turnstile';

/** How many AI searches are left today and whether the bot check is on. Comfort only: the API decides. */
export function useAiQuota() {
  return useQuery({
    queryKey: aiQuotaKey,
    queryFn: ({ signal }) => fetchAiQuota(signal),
    staleTime: 30_000,
    retry: false,
  });
}

/** The daily counter, the bot check (visitors without an account) and the limit state of AI search. */
export function useAiGuard() {
  const queryClient = useQueryClient();
  const quota = useAiQuota();
  const [token, setToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const data = quota.data;
  const needsToken = data !== undefined && !data.signed_in && data.turnstile_configured;
  return {
    data,
    token,
    setToken,
    resetSignal,
    needsToken,
    /** A search must not start without the bot check token when the API asks for it. */
    waitingForCheck: needsToken && token === null,
    limitReached: data?.quota.remaining === 0,
    /** Call after every search (answered or not): a token works once, the counter changed. */
    afterSearch: () => {
      setToken(null);
      setResetSignal((n) => n + 1);
      void queryClient.invalidateQueries({ queryKey: aiQuotaKey });
    },
  };
}
export type AiGuard = ReturnType<typeof useAiGuard>;

export function isLimitError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'plan_limit_reached';
}

export function isCaptchaError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'captcha_failed';
}

export interface AiGuardNotesProps {
  guard: AiGuard;
  /** The quota of the last answer, newer than the one fetched before it. */
  quota?: Quota | null;
  className?: string;
}

/** The counter ("3 AI searches left today") and the note that the bot check is not configured. */
export function AiGuardNotes({ guard, quota, className }: AiGuardNotesProps) {
  const t = useTranslations('ai-search');
  const data = guard.data;
  if (data === undefined) return null;
  const current = quota ?? data.quota;
  const remaining = current.remaining;
  return (
    <div className={className}>
      {remaining !== null ? (
        <p role="status" className="text-sm">
          {t('quota.remaining', { count: remaining })}
        </p>
      ) : null}
      {!data.signed_in && !data.turnstile_configured ? (
        <p className="text-xs">{t('quota.protectionNotConfigured')}</p>
      ) : null}
      {guard.needsToken && data.turnstile_site_key ? (
        <Turnstile
          siteKey={data.turnstile_site_key}
          onToken={guard.setToken}
          resetSignal={guard.resetSignal}
        />
      ) : null}
    </div>
  );
}

/** At the limit: what to do next, never a bare error. */
export function AiLimitMessage({
  data,
  linkClassName = 'underline',
}: {
  data: AiQuotaResponse | undefined;
  linkClassName?: string;
}) {
  const t = useTranslations('ai-search');
  const signedIn = data?.signed_in ?? false;
  const free = (data?.plan ?? 'free') === 'free';
  return (
    <div className="space-y-2">
      <p>{signedIn ? t('limit.signedIn') : t('limit.anonymous')}</p>
      <p className="flex flex-wrap gap-x-4">
        {!signedIn ? (
          <Link href="/register" className={`inline-flex min-h-11 items-center ${linkClassName}`}>
            {t('limit.makeAccount')}
          </Link>
        ) : null}
        {free ? (
          <Link href="/supporter" className={`inline-flex min-h-11 items-center ${linkClassName}`}>
            {t('limit.goPlus')}
          </Link>
        ) : null}
      </p>
      <p>{t('limit.orRegular')}</p>
    </div>
  );
}
