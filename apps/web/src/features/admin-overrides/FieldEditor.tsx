'use client';

import { Badge, Button, Callout, Input, Switch } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { deleteOverride, overridesKey, putOverride, reviewKey, trailKey } from './client';
import { errorKey, ValueText } from './display';
import {
  FIELD_KIND,
  type Override,
  type OverrideField,
  type OverrideValue,
  SAC_SCALES,
} from './schemas';
import {
  checkReason,
  checkSource,
  checkValue,
  REASON_MAX,
  type ValidationError,
} from './validation';

const fieldClass =
  'w-full rounded-md border border-border-strong bg-surface px-3 text-base text-text aria-invalid:border-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

function initialDraft(field: OverrideField, start: OverrideValue): string | boolean {
  if (FIELD_KIND[field] === 'bool') return start === true;
  return typeof start === 'string' ? start : '';
}

function FieldError({ id, message }: { id: string; message: string | null }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm font-semibold text-critical-text">
      {message}
    </p>
  );
}

/** The control that fits the field: text, long text, switch, T1–T6 list or URL. */
function ValueControl({
  field,
  draft,
  error,
  onChange,
}: {
  field: OverrideField;
  draft: string | boolean;
  error: string | null;
  onChange: (next: string | boolean) => void;
}) {
  const t = useTranslations('admin-overrides');
  const id = useId();
  const errorId = `${id}-error`;
  const label = t('form.value', { field: t(`fields.${field}`) });
  const kind = FIELD_KIND[field];

  if (kind === 'bool') {
    return (
      <Switch
        label={label}
        checked={draft === true}
        onCheckedChange={(checked) => onChange(checked)}
      />
    );
  }
  if (kind === 'longText') {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <textarea
          id={id}
          rows={5}
          maxLength={5000}
          value={typeof draft === 'string' ? draft : ''}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`${fieldClass} py-2`}
        />
        <FieldError id={errorId} message={error} />
      </div>
    );
  }
  if (kind === 'sac') {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <select
          id={id}
          value={typeof draft === 'string' ? draft : ''}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`${fieldClass} h-11`}
        >
          <option value="">{t('form.sacPlaceholder')}</option>
          {SAC_SCALES.map((scale) => (
            <option key={scale} value={scale}>
              {t(`sac.${scale}`)}
            </option>
          ))}
        </select>
        <FieldError id={errorId} message={error} />
      </div>
    );
  }
  return (
    <Input
      label={label}
      type={kind === 'url' ? 'url' : 'text'}
      inputMode={kind === 'url' ? 'url' : undefined}
      maxLength={kind === 'url' ? undefined : 200}
      hint={kind === 'url' ? t('form.urlHint') : undefined}
      value={typeof draft === 'string' ? draft : ''}
      onChange={(event) => onChange(event.target.value)}
      error={error ?? undefined}
    />
  );
}

/** One correctable field: today's value, the correction if any, and the form to change it. */
export function FieldEditor({
  slug,
  field,
  current,
  override,
}: {
  slug: string;
  field: OverrideField;
  current: OverrideValue | undefined;
  override: Override | undefined;
}) {
  const t = useTranslations('admin-overrides');
  const format = useFormatter();
  const queryClient = useQueryClient();
  const reasonId = useId();
  const [draft, setDraft] = useState<string | boolean>(() =>
    initialDraft(field, override ? override.value : (current ?? null)),
  );
  const [reason, setReason] = useState('');
  const [source, setSource] = useState(override?.source_url ?? '');
  const [errors, setErrors] = useState<{
    value?: ValidationError;
    reason?: ValidationError;
    source?: ValidationError;
  }>({});
  const [done, setDone] = useState<'saved' | 'deleted' | null>(null);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: overridesKey(slug) }),
      queryClient.invalidateQueries({ queryKey: trailKey(slug) }),
      queryClient.invalidateQueries({ queryKey: reviewKey }),
    ]);
  };

  const save = useMutation({
    mutationFn: (input: Parameters<typeof putOverride>[2]) => putOverride(slug, field, input),
    onSuccess: async () => {
      setDone('saved');
      setReason('');
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteOverride(slug, field),
    onSuccess: async () => {
      setDone('deleted');
      await refresh();
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setDone(null);
    const value = checkValue(field, draft);
    const reasonError = checkReason(reason);
    const sourceResult = checkSource(source);
    const next = {
      value: 'error' in value ? value.error : undefined,
      reason: reasonError ?? undefined,
      source: 'error' in sourceResult ? sourceResult.error : undefined,
    };
    setErrors(next);
    if ('error' in value || reasonError || 'error' in sourceResult) return;
    save.mutate({ value: value.value, reason: reason.trim(), source_url: sourceResult.value });
  };

  const message = (key: ValidationError | undefined) =>
    key ? t(`validation.${key}`, { min: 10, max: REASON_MAX }) : null;
  const failed = save.error ?? remove.error;
  const reasonLength = reason.trim().length;
  const label = t(`fields.${field}`);

  return (
    <li className="rounded-md border border-border p-4">
      <h3 className="text-lg font-semibold">{label}</h3>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
        <dt className="text-text-muted">{t('form.current')}</dt>
        <dd>
          <ValueText value={current} />
        </dd>
        <dt className="text-text-muted">{t('form.override')}</dt>
        <dd>
          {override ? (
            <span className="flex flex-col gap-1">
              <ValueText value={override.value} />
              <span className="text-sm text-text-muted">
                {t('form.overrideMeta', {
                  reason: override.reason,
                  author: override.created_by?.display_name ?? t('values.unknown'),
                  date: format.dateTime(new Date(override.created_at), { dateStyle: 'medium' }),
                })}
              </span>
              {override.status === 'needs_review' ? (
                <span>
                  <Badge tone="warning">{t('status.needs_review')}</Badge>
                </span>
              ) : null}
            </span>
          ) : (
            <span className="text-text-muted">{t('form.noOverride')}</span>
          )}
        </dd>
      </dl>

      {field === 'direction_reversed' ? (
        <div className="mt-3">
          <Callout variant="warning" title={t('direction.warningTitle')}>
            {t('direction.warning')}
          </Callout>
        </div>
      ) : null}

      <form
        className="mt-4 space-y-3"
        onSubmit={onSubmit}
        noValidate
        aria-label={t('form.editFor', { field: label })}
      >
        <ValueControl
          field={field}
          draft={draft}
          error={message(errors.value)}
          onChange={(next) => setDraft(next)}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor={reasonId} className="font-semibold">
            {t('form.reason')}
          </label>
          <textarea
            id={reasonId}
            rows={2}
            maxLength={REASON_MAX}
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={errors.reason ? true : undefined}
            aria-describedby={`${reasonId}-hint${errors.reason ? ` ${reasonId}-error` : ''}`}
            className={`${fieldClass} py-2`}
          />
          <p id={`${reasonId}-hint`} className="text-sm text-text-muted">
            {t('form.reasonHint', { count: reasonLength, min: 10, max: REASON_MAX })}
          </p>
          <FieldError id={`${reasonId}-error`} message={message(errors.reason)} />
        </div>
        <Input
          label={t('form.source')}
          type="url"
          inputMode="url"
          hint={t('form.sourceHint')}
          value={source}
          onChange={(event) => setSource(event.target.value)}
          error={message(errors.source) ?? undefined}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t('form.saving') : t('form.save')}
          </Button>
          {override ? (
            <Button
              type="button"
              variant="danger"
              disabled={remove.isPending}
              onClick={() => {
                setDone(null);
                remove.mutate();
              }}
              aria-label={t('form.deleteFor', { field: label })}
            >
              {t('form.delete')}
            </Button>
          ) : null}
        </div>
        <div aria-live="polite">
          {failed ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t(`errors.${errorKey(failed)}`)}
            </p>
          ) : null}
          {done && !failed ? <p>{t(`form.${done}`)}</p> : null}
        </div>
      </form>
    </li>
  );
}
