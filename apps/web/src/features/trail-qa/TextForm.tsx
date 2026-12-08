'use client';

import { Button, Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useState } from 'react';

import { qaErrorKey } from './api';

const fieldClass =
  'w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text aria-invalid:border-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

interface TextFormProps {
  /** Key prefix under `trail-qa`: `ask` or `answer`. */
  kind: 'ask' | 'answer';
  min: number;
  max: number;
  /** Rejects with an `ApiError` (or anything else); the form shows the failure, never a success. */
  onSubmit: (text: string) => Promise<unknown>;
  onCancel?: () => void;
}

/** A textarea with a visible label and hint, client-side length check and the API's errors. */
export function TextForm({ kind, min, max, onSubmit, onCancel }: TextFormProps) {
  const t = useTranslations('trail-qa');
  const id = useId();
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    setAlert(null);
    if (trimmed.length < min || trimmed.length > max) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setPending(true);
    try {
      await onSubmit(trimmed);
      setText('');
    } catch (failure) {
      setAlert(t(`errors.${qaErrorKey(failure)}`));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      {alert ? <Callout variant="critical" title={alert} /> : null}
      <label htmlFor={id} className="font-semibold">
        {t(`${kind}.label`)}
      </label>
      <p id={`${id}-hint`} className="text-sm text-text-muted">
        {t(`${kind}.hint`, { min, max })}
      </p>
      <textarea
        id={id}
        rows={3}
        maxLength={max}
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={`${id}-hint${invalid ? ` ${id}-error` : ''}`}
        className={fieldClass}
      />
      {invalid ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-critical-text">
          {t(`${kind}.invalid`, { min, max })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? t(`${kind}.submitting`) : t(`${kind}.submit`)}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
            {t('cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
