'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useId, useState } from 'react';

import type { TrailDetail } from '@/features/trail-page/api';
import { ApiError } from '@/lib/api';

import { isOsmNoteUrl, MAX_TEXT, MIN_TEXT, sendOsmNote } from './api';
import { type NotePosition, OsmNotePicker } from './OsmNotePicker';

const KNOWN_ERRORS = [
  'personal_data_not_allowed',
  'rate_limited',
  'email_not_verified',
  'unauthorized',
  'provider_not_configured',
  'provider_unavailable',
  'network_error',
  'validation_error',
] as const;

type KnownError = (typeof KNOWN_ERRORS)[number];

function errorKey(error: unknown): KnownError | 'generic' {
  if (error instanceof ApiError) {
    return (KNOWN_ERRORS as readonly string[]).includes(error.code)
      ? (error.code as KnownError)
      : 'generic';
  }
  return 'generic';
}

type GeoStatus = 'idle' | 'locating' | 'denied' | 'unsupported';

function formatPosition(position: NotePosition): string {
  return `${position.lat.toFixed(5)}, ${position.lon.toFixed(5)}`;
}

/** The form of the note. The position leaves the browser only when the user sends the note. */
export function OsmNoteForm({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('osm-note');
  const ids = useId();
  const [text, setText] = useState('');
  const [position, setPosition] = useState<NotePosition | null>(null);
  const [geo, setGeo] = useState<GeoStatus>('idle');
  const [submitted, setSubmitted] = useState(false);
  const send = useMutation({ mutationFn: sendOsmNote });

  const onPick = useCallback((picked: NotePosition) => {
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
  const textError =
    submitted && length < MIN_TEXT
      ? t('form.textTooShort', { min: MIN_TEXT })
      : length > MAX_TEXT
        ? t('form.textTooLong', { max: MAX_TEXT })
        : null;
  const positionError = submitted && !position ? t('form.positionMissing') : null;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!position || length < MIN_TEXT || length > MAX_TEXT || send.isPending) return;
    send.mutate({
      lon: position.lon,
      lat: position.lat,
      text: text.trim(),
      trail_slug: trail.slug,
    });
  };

  if (send.data) {
    const { url, note_id: noteId } = send.data;
    return (
      <div className="flex flex-col gap-3" role="status">
        <p className="font-medium">{t('success.title')}</p>
        {isOsmNoteUrl(url) ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
            {t('success.link', { id: noteId })}
          </a>
        ) : (
          <p>{t('success.id', { id: noteId })}</p>
        )}
        <p className="text-sm text-text-muted">{t('attribution')}</p>
      </div>
    );
  }

  const textId = `${ids}-text`;
  const positionId = `${ids}-position`;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Callout title={t('notice.title')}>{t('notice.body')}</Callout>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t('form.position')}</legend>
        <OsmNotePicker trail={trail} position={position} onPick={onPick} />
        <p className="text-sm text-text-muted">{t('form.positionHint')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={locate} disabled={geo === 'locating'}>
            {geo === 'locating' ? t('form.locating') : t('form.useCurrent')}
          </Button>
          <p id={positionId} className="text-sm" aria-live="polite">
            {position
              ? t('form.positionChosen', { position: formatPosition(position) })
              : t('form.positionNone')}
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

      <div className="flex flex-col gap-1">
        <label htmlFor={textId} className="text-sm font-medium">
          {t('form.text')}
        </label>
        <textarea
          id={textId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          maxLength={MAX_TEXT + 200}
          aria-invalid={textError ? true : undefined}
          aria-describedby={`${textId}-hint${textError ? ` ${textId}-error` : ''}`}
          className="rounded-md border border-border-strong bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted aria-invalid:border-critical focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        <p id={`${textId}-hint`} className="text-sm text-text-muted">
          {t('form.textHint', { min: MIN_TEXT, max: MAX_TEXT })}{' '}
          {t('form.count', { count: length })}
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

      <p className="text-sm text-text-muted">{t('attribution')}</p>
      <Button type="submit" disabled={send.isPending}>
        {send.isPending ? t('form.sending') : t('form.submit')}
      </Button>
    </form>
  );
}
