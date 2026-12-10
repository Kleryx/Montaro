'use client';

import { useMutation } from '@tanstack/react-query';
import { Button, Callout } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { loginUrl } from '@/features/groups/form';
import type { TrailDetail } from '@/features/trail-page/api';
import { Link, usePathname } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

import { askAboutTrail, MAX_QUESTION, MIN_QUESTION } from './api';

function isLimitError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'plan_limit_reached';
}

function isBudgetError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'ai_budget_exhausted';
}

/** Slot of the trail page: a question about this trail, answered only from the data on the page. */
export function AssistantSection({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-assistant');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const pathname = usePathname();
  const fieldId = useId();
  const { status } = useSession();
  const [text, setText] = useState('');

  const ask = useMutation({
    mutationFn: (question: string) => askAboutTrail(trail.slug, question, locale),
  });

  const question = text.trim().replace(/\s+/g, ' ');
  const tooShort = question.length < MIN_QUESTION;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (tooShort || ask.isPending) return;
    ask.mutate(question);
  }

  function errorMessage(error: unknown): string {
    if (error instanceof ApiError) {
      if (error.code === 'provider_not_configured') return t('errors.notConfigured');
      if (error.code === 'rate_limited' || error.status === 429) return t('errors.rateLimited');
      if (error.code === 'provider_unavailable' || error.status === 502) {
        return t('errors.unavailable');
      }
      if (error.status === 401) return t('errors.signIn');
      if (error.code === 'question_too_short') return t('errors.tooShort', { min: MIN_QUESTION });
      if (error.code === 'question_too_long') return t('errors.tooLong', { max: MAX_QUESTION });
      if (error.code === 'network_error') return t('errors.network');
    }
    return t('errors.generic');
  }

  const headingId = `${fieldId}-title`;
  const result = ask.data;

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('title')}
      </h2>
      <p className="text-text-muted">{t('description')}</p>

      {status === 'anonymous' ? (
        <p>
          <Link href={loginUrl(pathname)} className="inline-flex min-h-11 items-center underline">
            {t('signIn')}
          </Link>
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={fieldId} className="font-medium">
              {t('label')}
            </label>
            <textarea
              id={fieldId}
              value={text}
              maxLength={MAX_QUESTION}
              rows={2}
              aria-describedby={`${fieldId}-hint`}
              onChange={(event) => setText(event.target.value)}
              className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text"
            />
            <p id={`${fieldId}-hint`} className="text-sm text-text-muted">
              {t('hint', { min: MIN_QUESTION, max: MAX_QUESTION })}
            </p>
          </div>
          <Button type="submit" disabled={tooShort || ask.isPending}>
            {ask.isPending ? t('asking') : t('submit')}
          </Button>
        </form>
      )}

      {ask.isError ? (
        isLimitError(ask.error) ? (
          <Callout variant="warning" title={t('limit.title')}>
            <p>{status === 'authenticated' ? t('limit.signedIn') : t('limit.anonymous')}</p>
            <p className="flex flex-wrap gap-x-4">
              {status === 'authenticated' ? (
                <Link href="/pricing" className="inline-flex min-h-11 items-center underline">
                  {t('limit.goPlus')}
                </Link>
              ) : (
                <Link href="/register" className="inline-flex min-h-11 items-center underline">
                  {t('limit.makeAccount')}
                </Link>
              )}
            </p>
            <p>{t('limit.safetyStillWorks')}</p>
          </Callout>
        ) : isBudgetError(ask.error) ? (
          <Callout variant="warning" title={t('budget.title')}>
            <p>{t('budget.body')}</p>
          </Callout>
        ) : (
          <Callout variant="critical" title={errorMessage(ask.error)} />
        )
      ) : null}

      {result ? (
        <div aria-live="polite" className="space-y-2 rounded-md border border-border p-3">
          <p>{result.answer}</p>
          {result.refused ? null : (
            <>
              <p className="text-sm text-text-muted">{t('generated')}</p>
              {result.used_fields.length > 0 ? (
                <p className="text-sm text-text-muted">
                  {t('usedFields')}{' '}
                  {result.used_fields.map((field) => t(`fields.${field}`)).join(', ')}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
