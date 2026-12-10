'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { PhotoUpload } from '@/features/photo-upload/PhotoUpload';
import { ApiError } from '@/lib/api';

import {
  type Condition,
  CONDITIONS,
  createReport,
  MAX_CONDITIONS,
  MAX_TEXT,
  reportErrorKey,
  reportsKey,
  type TrailReport,
} from './api';
import { conditionIcon } from './ConditionLabel';
import {
  DATE_PRESETS,
  earliestIso,
  type FormErrors,
  presetIso,
  todayIso,
  validateReport,
} from './form';

/**
 * „Raportează condițiile”: tour date, conditions (1–6) and text. After the report is created,
 * the same view offers the photo upload, aimed at the new report.
 */
export function ReportForm({ slug, onClose }: { slug: string; onClose?: () => void }) {
  const t = useTranslations('trail-reports');
  const client = useQueryClient();
  const ids = useId();
  const [hikedOn, setHikedOn] = useState('');
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [created, setCreated] = useState<TrailReport | null>(null);

  const mutation = useMutation({
    mutationFn: (input: { hiked_on: string; conditions: Condition[]; text: string }) =>
      createReport(slug, input),
    onSuccess: async (report) => {
      setCreated(report);
      await client.invalidateQueries({ queryKey: reportsKey(slug) });
    },
  });

  function toggle(condition: Condition) {
    setConditions((all) =>
      all.includes(condition) ? all.filter((value) => value !== condition) : [...all, condition],
    );
  }

  function submit() {
    const { value, errors: found } = validateReport({ hiked_on: hikedOn, conditions, text });
    setErrors(found);
    if (value) mutation.mutate(value);
  }

  if (created) {
    return (
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
        <p role="status" className="font-medium">
          {t('form.created')}
        </p>
        <PhotoUpload target={{ type: 'report', id: created.id }} />
        {onClose ? (
          <Button variant="secondary" className="self-start" onClick={onClose}>
            {t('form.done')}
          </Button>
        ) : null}
      </div>
    );
  }

  const failure = mutation.error;
  const failureKey = failure ? reportErrorKey(failure) : null;
  const fieldError = (key: keyof FormErrors) =>
    errors[key] ? t(`form.errors.${errors[key]}`, { max: MAX_TEXT, limit: MAX_CONDITIONS }) : null;
  const dateError = fieldError('hiked_on');
  const conditionsError = fieldError('conditions');
  const textError = fieldError('text');
  const today = todayIso();

  return (
    <form
      noValidate
      aria-labelledby={`${ids}-title`}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto"
    >
      <h3 id={`${ids}-title`} className="sr-only">
        {t('form.title')}
      </h3>
      <p className="text-sm text-text-muted">{t('form.intro')}</p>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-date`} className="font-medium">
          {t('form.hikedOn')}
        </label>
        <p id={`${ids}-date-hint`} className="text-sm text-text-muted">
          {t('form.hikedOnHint')}
        </p>
        <input
          id={`${ids}-date`}
          type="date"
          required
          min={earliestIso()}
          max={today}
          value={hikedOn}
          onChange={(event) => setHikedOn(event.target.value)}
          aria-invalid={dateError ? true : undefined}
          aria-describedby={`${ids}-date-hint${dateError ? ` ${ids}-date-error` : ''}`}
          className="min-h-11 max-w-60 rounded-md border border-border-strong bg-surface px-3 text-text"
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('form.presets')}>
          {DATE_PRESETS.map((preset) => {
            const value = presetIso(preset);
            const chosen = hikedOn === value;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={chosen}
                onClick={() => setHikedOn(value)}
                className="mt-press inline-flex min-h-9 items-center rounded-full border border-border-strong px-3 text-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:font-semibold aria-pressed:text-on-brand"
              >
                {t(`form.preset.${preset}`)}
              </button>
            );
          })}
        </div>
        {dateError ? (
          <p id={`${ids}-date-error`} role="alert" className="font-medium text-critical-text">
            {dateError}
          </p>
        ) : null}
      </div>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={`${ids}-cond-hint${conditionsError ? ` ${ids}-cond-error` : ''}`}
      >
        <legend className="mb-1 font-medium">{t('form.conditions')}</legend>
        <p id={`${ids}-cond-hint`} className="text-sm text-text-muted">
          {t('form.conditionsHint', { max: MAX_CONDITIONS })}
        </p>
        <div className="flex flex-wrap gap-2">
          {CONDITIONS.map((condition) => (
            // One chip per condition that fills in when chosen, a single frame and no ring around it.
            <label
              key={condition}
              className="relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-surface px-3 text-sm text-text hover:bg-surface-muted has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:font-semibold has-[:checked]:text-on-brand has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
            >
              <input
                type="checkbox"
                checked={conditions.includes(condition)}
                onChange={() => toggle(condition)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <span aria-hidden="true">{conditionIcon(condition)}</span>
              <span>{t(`conditions.${condition}`)}</span>
            </label>
          ))}
        </div>
        {conditionsError ? (
          <p id={`${ids}-cond-error`} role="alert" className="font-medium text-critical-text">
            {conditionsError}
          </p>
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-text`} className="font-medium">
          {t('form.text')}
        </label>
        <p id={`${ids}-text-hint`} className="text-sm text-text-muted">
          {t('form.textHint')}
        </p>
        <textarea
          id={`${ids}-text`}
          rows={4}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={textError ? true : undefined}
          aria-describedby={`${ids}-text-hint ${ids}-counter${textError ? ` ${ids}-text-error` : ''}`}
          className="rounded-md border border-border-strong bg-surface p-3 text-text"
        />
        <p id={`${ids}-counter`} className="text-sm text-text-muted tabular-nums">
          {t('form.counter', { count: text.length, max: MAX_TEXT })}
        </p>
        {textError ? (
          <p id={`${ids}-text-error`} role="alert" className="font-medium text-critical-text">
            {textError}
          </p>
        ) : null}
      </div>

      {failureKey ? (
        <Callout variant="critical" title={t(`errors.${failureKey}`)}>
          {failure instanceof ApiError && failureKey === 'email_not_verified' ? (
            <p>{t('errors.email_not_verified_hint')}</p>
          ) : null}
        </Callout>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t('form.submitting') : t('form.submit')}
        </Button>
        {onClose ? (
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('form.cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
