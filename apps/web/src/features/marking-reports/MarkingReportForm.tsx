'use client';

import { Button, Callout, Input } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useId, useState } from 'react';

import { PhotoUpload } from '@/features/photo-upload/PhotoUpload';
import type { TrailDetail } from '@/features/trail-page/api';
import { ApiError } from '@/lib/api';

import {
  createMarkingReport,
  isObservedOnValid,
  MARKING_KINDS,
  MAX_TEXT,
  type MarkingKind,
  toDateInput,
} from './api';
import { MarkingReportPicker, type ReportPosition } from './MarkingReportPicker';

const KNOWN_ERRORS = [
  'unauthorized',
  'email_not_verified',
  'rate_limited',
  'outside_coverage',
  'invalid_geometry',
  'validation_error',
  'not_found',
  'network_error',
] as const;

function errorKey(error: unknown): (typeof KNOWN_ERRORS)[number] | 'generic' {
  if (error instanceof ApiError) {
    if ((KNOWN_ERRORS as readonly string[]).includes(error.code)) {
      return error.code as (typeof KNOWN_ERRORS)[number];
    }
    if (error.status === 401) return 'unauthorized';
    if (error.status === 429) return 'rate_limited';
  }
  return 'generic';
}

type GeoStatus = 'idle' | 'locating' | 'denied' | 'unsupported';

function formatPosition(position: ReportPosition): string {
  return `${position.lat.toFixed(5)}, ${position.lon.toFixed(5)}`;
}

/**
 * The report form, then (once the report exists) the photo upload. The position leaves the browser
 * only when the user sends the report.
 */
export function MarkingReportForm({
  trail,
  onClose,
}: {
  trail: TrailDetail;
  onClose?: () => void;
}) {
  const t = useTranslations('marking-reports');
  const ids = useId();
  const [kind, setKind] = useState<MarkingKind | null>(null);
  const [position, setPosition] = useState<ReportPosition | null>(null);
  const [geo, setGeo] = useState<GeoStatus>('idle');
  const [observedOn, setObservedOn] = useState(() => toDateInput(new Date()));
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const send = useMutation({ mutationFn: createMarkingReport });

  const onPick = useCallback((picked: ReportPosition) => {
    setPosition(picked);
    setGeo('idle');
  }, []);

  const locate = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeo('unsupported');
      return;
    }
    setGeo('locating');
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setPosition({ lon: result.coords.longitude, lat: result.coords.latitude });
        setGeo('idle');
      },
      () => setGeo('denied'),
    );
  };

  const length = text.trim().length;
  const kindError = submitted && !kind ? t('form.kindMissing') : null;
  const positionError = submitted && !position ? t('form.locationMissing') : null;
  const dateError =
    submitted && !isObservedOnValid(observedOn) ? t('form.observedOnInvalid') : undefined;
  const textError = length > MAX_TEXT ? t('form.textTooLong', { max: MAX_TEXT }) : null;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!kind || !position || !isObservedOnValid(observedOn) || length > MAX_TEXT) return;
    if (send.isPending) return;
    send.mutate({
      trail_id: trail.id,
      geometry: { type: 'Point', coordinates: [position.lon, position.lat] },
      kind,
      text: text.trim() || null,
      observed_on: observedOn,
    });
  };

  if (send.data) {
    return (
      <div className="flex flex-col gap-4">
        <div role="status" className="flex flex-col gap-1">
          <p className="font-medium">{t('sent.title')}</p>
          <p className="text-sm text-text-muted">{t('sent.body')}</p>
        </div>
        <PhotoUpload target={{ type: 'marking_report', id: send.data.id }} />
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('sent.done')}
        </Button>
      </div>
    );
  }

  const textId = `${ids}-text`;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="rounded-md border border-border bg-surface-muted p-3 text-sm">{t('intro')}</p>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={kindError ? `${ids}-kind-err` : undefined}
      >
        <legend className="mb-1 text-sm font-medium">{t('form.kind')}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {MARKING_KINDS.map((value) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-3 has-[:checked]:border-brand has-[:checked]:bg-surface-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
            >
              <input
                type="radio"
                name={`${ids}-kind`}
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
                className="size-5"
              />
              <span>{t(`kinds.${value}`)}</span>
            </label>
          ))}
        </div>
        {kindError ? (
          <p id={`${ids}-kind-err`} role="alert" className="text-sm font-medium text-critical-text">
            {kindError}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t('form.location')}</legend>
        <MarkingReportPicker trail={trail} position={position} onPick={onPick} />
        <p className="text-sm text-text-muted">{t('form.locationHint')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={locate} disabled={geo === 'locating'}>
            {geo === 'locating' ? t('form.locating') : t('form.useCurrent')}
          </Button>
          <p className="text-sm" aria-live="polite">
            {position
              ? t('form.locationChosen', { position: formatPosition(position) })
              : t('form.locationNone')}
          </p>
        </div>
        {geo === 'denied' ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('form.geoDenied')}
          </p>
        ) : null}
        {geo === 'unsupported' ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('form.geoUnsupported')}
          </p>
        ) : null}
        {positionError ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {positionError}
          </p>
        ) : null}
      </fieldset>

      <Input
        type="date"
        label={t('form.observedOn')}
        value={observedOn}
        max={toDateInput(new Date())}
        onChange={(event) => setObservedOn(event.target.value)}
        error={dateError}
      />

      <div className="flex flex-col gap-1">
        <label htmlFor={textId} className="text-sm font-medium">
          {t('form.text')}
        </label>
        <textarea
          id={textId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={4}
          aria-invalid={textError ? true : undefined}
          aria-describedby={`${textId}-hint${textError ? ` ${textId}-error` : ''}`}
          className="rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted aria-invalid:border-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        <p id={`${textId}-hint`} className="text-sm text-text-muted">
          {t('form.textHint', { max: MAX_TEXT })} {t('form.count', { count: length })}
        </p>
        {textError ? (
          <p id={`${textId}-error`} className="text-sm font-medium text-critical-text">
            {textError}
          </p>
        ) : null}
      </div>

      {send.isError ? (
        <Callout variant="critical" title={t('error.title')}>
          {t(`error.${errorKey(send.error)}`)}
        </Callout>
      ) : null}

      <Button type="submit" disabled={send.isPending}>
        {send.isPending ? t('form.sending') : t('form.submit')}
      </Button>
    </form>
  );
}
