'use client';

import { Button } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { ApiError } from '@/lib/api';

import { MAX_TEXT_LENGTH, type Review, saveMyReview } from './api';
import { errorKey, type FormErrors, todayIso, validateReview } from './form';
import { VerifyNotice } from './VerifyNotice';

/** Create or edit the signed-in user's own review of a trail. */
export function ReviewForm({
  slug,
  existing,
  onSaved,
  onDelete,
  deleting,
}: {
  slug: string;
  existing: Review | null;
  onSaved: (review: Review) => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const t = useTranslations('trail-reviews');
  const ids = useId();
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [hikedOn, setHikedOn] = useState(existing?.hiked_on ?? '');
  const [text, setText] = useState(existing?.text ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [confirming, setConfirming] = useState(false);

  const mutation = useMutation({
    mutationFn: (input: { rating: number; text: string; hiked_on: string }) =>
      saveMyReview(slug, input),
    onSuccess: (review) => {
      onSaved(review);
    },
  });

  function submit() {
    const { value, errors: found } = validateReview({ rating, text, hiked_on: hikedOn });
    setErrors(found);
    if (value) mutation.mutate(value);
  }

  const failure = mutation.error;
  const unverified = failure instanceof ApiError && failure.code === 'email_not_verified';
  const fieldError = (key: keyof FormErrors) =>
    errors[key] ? t(`form.errors.${errors[key]}`, { max: MAX_TEXT_LENGTH }) : null;
  const ratingError = fieldError('rating');
  const dateError = fieldError('hiked_on');
  const textError = fieldError('text');

  return (
    <form
      noValidate
      aria-labelledby={`${ids}-title`}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4"
    >
      <h3 id={`${ids}-title`} className="text-lg font-semibold">
        {existing ? t('form.editTitle') : t('form.title')}
      </h3>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={ratingError ? `${ids}-rating-error` : undefined}
      >
        <legend className="mb-1 font-medium">{t('form.rating')}</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="relative inline-flex min-h-12 min-w-12 cursor-pointer justify-center items-center gap-1 rounded-md border border-border-strong px-3 has-[:checked]:border-brand has-[:checked]:bg-surface-muted has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
            >
              <input
                type="radio"
                name={`${ids}-rating`}
                value={n}
                checked={rating === n}
                onChange={() => setRating(n)}
                aria-label={t('form.ratingOption', { rating: n })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <span aria-hidden="true">
                {n} <span className="text-star">★</span>
              </span>
            </label>
          ))}
        </div>
        {ratingError ? (
          <p id={`${ids}-rating-error`} role="alert" className="font-medium text-critical-text">
            {ratingError}
          </p>
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-date`} className="font-medium">
          {t('form.hikedOn')}
        </label>
        <input
          id={`${ids}-date`}
          type="date"
          required
          max={todayIso()}
          value={hikedOn}
          onChange={(event) => setHikedOn(event.target.value)}
          aria-invalid={dateError ? true : undefined}
          aria-describedby={dateError ? `${ids}-date-error` : undefined}
          className="min-h-11 max-w-60 rounded-md border border-border-strong bg-surface px-3 text-text"
        />
        {dateError ? (
          <p id={`${ids}-date-error`} role="alert" className="font-medium text-critical-text">
            {dateError}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-text`} className="font-medium">
          {t('form.text')}
        </label>
        <p id={`${ids}-hint`} className="text-sm text-text-muted">
          {t('form.textHint')}
        </p>
        <textarea
          id={`${ids}-text`}
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={textError ? true : undefined}
          aria-describedby={`${ids}-hint ${ids}-counter${textError ? ` ${ids}-text-error` : ''}`}
          className="rounded-md border border-border-strong bg-surface p-3 text-text"
        />
        <p id={`${ids}-counter`} className="text-sm text-text-muted tabular-nums">
          {t('form.counter', { count: text.length, max: MAX_TEXT_LENGTH })}
        </p>
        {textError ? (
          <p id={`${ids}-text-error`} role="alert" className="font-medium text-critical-text">
            {textError}
          </p>
        ) : null}
      </div>

      {unverified ? <VerifyNotice /> : null}
      {failure && !unverified ? (
        <p role="alert" className="font-medium text-critical-text">
          {t(`errors.${errorKey(failure)}`)}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t('form.saving') : existing ? t('form.save') : t('form.submit')}
        </Button>
        {existing && !confirming ? (
          <Button variant="secondary" onClick={() => setConfirming(true)} disabled={deleting}>
            {t('form.delete')}
          </Button>
        ) : null}
      </div>
      {existing && confirming ? (
        <div role="group" aria-label={t('form.deleteAsk')} className="flex flex-col gap-2">
          <p className="font-medium">{t('form.deleteAsk')}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={onDelete} disabled={deleting}>
              {deleting ? t('form.deleting') : t('form.deleteConfirm')}
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={deleting}>
              {t('form.deleteCancel')}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
