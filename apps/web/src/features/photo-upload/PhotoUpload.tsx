'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { type FormEvent, useId, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  ALLOWED_TYPES,
  type AllowedType,
  completeUpload,
  type CompleteBody,
  MAX_FILES,
  MAX_TEXT,
  type PhotoTarget,
  putFile,
  requestUpload,
} from './api';
import { readGpsLocation } from './exif';
import { checkFile } from './validate';

type ItemState = 'ready' | 'uploading' | 'done' | 'error';

interface Item {
  key: number;
  file: File;
  type: AllowedType | null;
  caption: string;
  altText: string;
  state: ItemState;
  progress: number;
  /** Error code shown to the user (a local check or an API error). */
  error: string | null;
  noGps: boolean;
}

const KNOWN_ERRORS = new Set([
  'file_too_large',
  'unsupported_media_type',
  'rate_limited',
  'email_not_verified',
  'unauthorized',
  'upload_not_found',
  'upload_failed',
  'network_error',
]);

function errorCode(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'unauthorized';
    if (KNOWN_ERRORS.has(error.code)) return error.code;
    if (error.status === 429) return 'rate_limited';
    if (error.status === 413) return 'file_too_large';
    if (error.status === 415) return 'unsupported_media_type';
    return 'generic';
  }
  return 'generic';
}

/** Errors after which the next files would fail the same way, so the batch stops. */
const STOPS_BATCH = new Set(['rate_limited', 'email_not_verified', 'unauthorized']);

export interface PhotoUploadProps {
  target: PhotoTarget;
  /** Called after at least one photo was sent. */
  onUploaded?: () => void;
  onClose?: () => void;
}

/**
 * Photo upload: up to 5 files, checked locally, sent with a presigned PUT (with progress). The
 * location is read from EXIF and sent only when the user ticks "Attach the photo location".
 */
export function PhotoUpload({ target, onUploaded, onClose }: PhotoUploadProps) {
  const t = useTranslations('photos');
  const client = useQueryClient();
  const inputId = useId();
  const counter = useRef(0);
  const [items, setItems] = useState<Item[]>([]);
  const [attachLocation, setAttachLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tooMany, setTooMany] = useState(false);

  function patch(key: number, change: Partial<Item>) {
    setItems((all) => all.map((item) => (item.key === key ? { ...item, ...change } : item)));
  }

  function onChoose(files: FileList | null) {
    if (!files) return;
    const incoming = Array.from(files);
    const room = Math.max(0, MAX_FILES - items.length);
    setTooMany(incoming.length > room);
    const added: Item[] = incoming.slice(0, room).map((file) => {
      const checked = checkFile(file);
      counter.current += 1;
      return {
        key: counter.current,
        file,
        type: 'type' in checked ? checked.type : null,
        caption: '',
        altText: '',
        state: 'problem' in checked ? 'error' : 'ready',
        progress: 0,
        error: 'problem' in checked ? checked.problem : null,
        noGps: false,
      };
    });
    setItems((all) => [...all, ...added]);
  }

  async function sendOne(item: Item): Promise<string | null> {
    if (!item.type) return 'unsupported_media_type';
    patch(item.key, { state: 'uploading', progress: 0, error: null, noGps: false });
    try {
      const ticket = await requestUpload({ type: item.type, size: item.file.size }, target);
      await putFile(ticket.upload_url, item.file, item.type, (progress) =>
        patch(item.key, { progress }),
      );
      const body: CompleteBody = {
        caption: item.caption.trim() || null,
        alt_text: item.altText.trim() || null,
        taken_at: null,
      };
      let noGps = false;
      if (attachLocation) {
        const location = await readGpsLocation(item.file);
        body.location = location;
        noGps = location === null;
      }
      await completeUpload(ticket.upload_id, body);
      patch(item.key, { state: 'done', progress: 100, noGps });
      return null;
    } catch (error) {
      const code = errorCode(error);
      patch(item.key, { state: 'error', error: code });
      return code;
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    let sent = false;
    for (const item of items) {
      if (item.state !== 'ready' && !(item.state === 'error' && item.type)) continue;
      const failure = await sendOne(item);
      if (failure === null) sent = true;
      else if (STOPS_BATCH.has(failure)) break;
    }
    setBusy(false);
    if (sent) {
      await client.invalidateQueries({ queryKey: ['photos'] });
      onUploaded?.();
    }
  }

  const pending = items.filter(
    (item) => item.state === 'ready' || (item.state === 'error' && item.type),
  );
  const allDone = items.length > 0 && items.every((item) => item.state === 'done');

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby={`${inputId}-title`}
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4"
    >
      <h3 id={`${inputId}-title`} className="text-lg font-semibold">
        {t('upload.title')}
      </h3>

      <div className="flex flex-col gap-1">
        <label
          htmlFor={inputId}
          className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-full border border-border-strong bg-surface px-4 text-base font-medium text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus hover:bg-surface-muted"
        >
          {t('upload.choose')}
        </label>
        <input
          id={inputId}
          type="file"
          multiple
          accept={[...ALLOWED_TYPES, '.heic', '.heif'].join(',')}
          disabled={busy || items.length >= MAX_FILES}
          className="sr-only"
          aria-describedby={`${inputId}-hint`}
          onChange={(event) => {
            onChoose(event.target.files);
            event.target.value = '';
          }}
        />
        <p id={`${inputId}-hint`} className="text-sm text-text-muted">
          {t('upload.hint', { max: MAX_FILES })}
        </p>
        {tooMany ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('upload.tooMany', { max: MAX_FILES })}
          </p>
        ) : null}
      </div>

      {items.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {items.map((item) => (
            <li
              key={item.key}
              aria-label={t('upload.file', { name: item.file.name })}
              className="flex flex-col gap-3 rounded-md border border-border p-3"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{item.file.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy && item.state === 'uploading'}
                  aria-label={t('upload.remove', { name: item.file.name })}
                  onClick={() => setItems((all) => all.filter((it) => it.key !== item.key))}
                >
                  <span aria-hidden="true">✕</span>
                </Button>
              </div>
              {item.state !== 'error' || item.type ? (
                <>
                  <Input
                    label={t('upload.caption')}
                    hint={t('upload.captionHint')}
                    maxLength={MAX_TEXT}
                    value={item.caption}
                    disabled={item.state === 'uploading' || item.state === 'done'}
                    onChange={(event) => patch(item.key, { caption: event.target.value })}
                  />
                  <Input
                    label={t('upload.altText')}
                    hint={t('upload.altTextHint')}
                    maxLength={MAX_TEXT}
                    value={item.altText}
                    disabled={item.state === 'uploading' || item.state === 'done'}
                    onChange={(event) => patch(item.key, { altText: event.target.value })}
                  />
                </>
              ) : null}
              {item.state === 'uploading' || item.state === 'done' ? (
                <div className="flex items-center gap-3">
                  <progress
                    className="h-3 flex-1"
                    max={100}
                    value={item.progress}
                    aria-label={t('upload.progress', { name: item.file.name })}
                  />
                  <span className="w-12 text-end text-sm tabular-nums">
                    {t('upload.percent', { percent: item.progress })}
                  </span>
                </div>
              ) : null}
              {item.state === 'done' ? (
                <p role="status" className="text-sm font-medium">
                  {t('upload.done')}
                  {item.noGps ? ` ${t('upload.noGps')}` : ''}
                </p>
              ) : null}
              {item.state === 'error' && item.error ? (
                <p role="alert" className="text-sm font-medium text-critical-text">
                  {t(`upload.errors.${KNOWN_ERRORS.has(item.error) ? item.error : 'generic'}`)}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col gap-1">
        <Checkbox
          label={t('upload.attachLocation')}
          checked={attachLocation}
          disabled={busy}
          onCheckedChange={(value) => setAttachLocation(value === true)}
        />
        <p className="text-sm text-text-muted">{t('upload.attachLocationHint')}</p>
      </div>

      {allDone ? (
        <p role="status" className="font-medium">
          {t('upload.allDone')}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || pending.length === 0}>
          {busy ? t('upload.submitting') : t('upload.submit')}
        </Button>
        {onClose ? (
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('upload.close')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
