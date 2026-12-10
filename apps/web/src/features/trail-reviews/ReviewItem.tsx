'use client';

import { Button } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { PlanBadge } from '@/features/billing/SupporterBadge';
import { FlagButton } from '@/features/flag-content/FlagButton';

import { markHelpful, type Review } from './api';
import { errorKey } from './form';
import { Stars } from './Stars';
import { TranslatedText } from './Translate';

/** One review: author, date hiked, rating (stars and text), text, "Helpful" and flag. */
export function ReviewItem({
  review,
  isOwn,
  helpedByMe,
  onHelpful,
}: {
  review: Review;
  isOwn: boolean;
  helpedByMe: boolean;
  onHelpful: (id: string) => void;
}) {
  const t = useTranslations('trail-reviews');
  const format = useFormatter();
  const [count, setCount] = useState(review.helpful_count);
  const mutation = useMutation({
    mutationFn: () => markHelpful(review.id),
    onSuccess: (result) => {
      setCount(result.helpful_count);
      onHelpful(review.id);
    },
  });
  const done = helpedByMe || mutation.isSuccess;
  const shownCount = Math.max(count, review.helpful_count);
  const date = format.dateTime(new Date(`${review.hiked_on}T00:00:00Z`), {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

  return (
    <li className="list-none">
      <article className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h4 className="font-semibold">
            {review.author.display_name}
            {isOwn ? <span className="ml-2 text-sm font-normal">({t('list.yours')})</span> : null}
          </h4>
          {review.author.badge ? <PlanBadge badge={review.author.badge} /> : null}
          <span className="flex items-center gap-2">
            <Stars value={review.rating} />
            <span className="font-medium">{t('rating.value', { rating: review.rating })}</span>
          </span>
        </header>
        <p className="text-sm text-text-muted">{t('list.hikedOn', { date })}</p>
        {review.text ? <TranslatedText reviewId={review.id} text={review.text} /> : null}
        <div className="flex flex-wrap items-center gap-2">
          {isOwn ? (
            <span className="text-sm text-text-muted">
              {t('helpful.button', { count: shownCount })}
            </span>
          ) : (
            <Button
              variant="secondary"
              aria-pressed={done}
              aria-label={t(done ? 'helpful.doneFor' : 'helpful.buttonFor', {
                name: review.author.display_name,
                count: shownCount,
              })}
              disabled={mutation.isPending || done}
              onClick={() => mutation.mutate()}
            >
              {done
                ? t('helpful.done', { count: shownCount })
                : t('helpful.button', { count: shownCount })}
            </Button>
          )}
          <FlagButton target={{ type: 'review', id: review.id }} />
        </div>
        {mutation.error ? (
          <p role="alert" className="font-medium text-critical-text">
            {t(`errors.${errorKey(mutation.error)}`)}
          </p>
        ) : null}
      </article>
    </li>
  );
}
