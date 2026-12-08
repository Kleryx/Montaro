'use client';

import { Button } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { ApiError } from '@/lib/api';

import { translateReview } from './api';

/** Key under `trail-reviews.translate.errors` for a failed translation. */
export function translateErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'generic';
  switch (error.code) {
    case 'translation_not_needed':
      return 'not_needed';
    case 'provider_not_configured':
    case 'provider_unavailable':
      return 'unavailable';
    case 'rate_limited':
      return 'rate_limited';
    case 'unauthorized':
      return 'unauthorized';
    default:
      return error.status === 401 ? 'unauthorized' : 'generic';
  }
}

/**
 * The text of a review, with a "Translate" button. The translation is only requested on click,
 * is always labelled as machine-made, and the original stays one click away.
 */
export function TranslatedText({ reviewId, text }: { reviewId: string; text: string }) {
  const t = useTranslations('trail-reviews');
  const locale = useLocale() === 'en' ? 'en' : 'ro';
  const [showOriginal, setShowOriginal] = useState(false);
  const mutation = useMutation({ mutationFn: () => translateReview(reviewId, locale) });
  const translated = mutation.data?.text;
  const showing = translated !== undefined && !showOriginal;

  return (
    <div className="flex flex-col gap-2">
      <p className="whitespace-pre-line break-words" lang={showing ? locale : undefined}>
        {showing ? translated : text}
      </p>
      {translated !== undefined ? (
        <div className="flex flex-wrap items-center gap-2">
          {showing ? <p className="text-sm text-text-muted">{t('translate.label')}</p> : null}
          <Button variant="secondary" onClick={() => setShowOriginal((value) => !value)}>
            {showing ? t('translate.showOriginal') : t('translate.showTranslation')}
          </Button>
        </div>
      ) : (
        <div>
          <Button
            variant="secondary"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? t('translate.loading') : t('translate.button')}
          </Button>
        </div>
      )}
      {mutation.error ? (
        <p role="alert" className="font-medium text-critical-text">
          {t(`translate.errors.${translateErrorKey(mutation.error)}`)}
        </p>
      ) : null}
    </div>
  );
}
