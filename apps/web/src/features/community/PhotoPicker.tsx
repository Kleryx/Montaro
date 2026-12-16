'use client';

import { Input } from '@montaro/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { errorKey } from './client';
import { MAX_PHOTO_TEXT, MAX_POST_PHOTOS } from './schemas';
import { Button, Icon, RoundButton } from './ui';

export interface PickedPhoto {
  key: number;
  file: File;
  /** Browser-local address for the preview; revoked when the photo leaves the list. */
  previewUrl: string;
  caption: string;
  altText: string;
  /** Set once the file is on the server; a retry then skips this photo. */
  uploadId: string | null;
  state: 'ready' | 'uploading' | 'done' | 'error';
  progress: number;
  error: unknown;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

/**
 * Up to 10 photos: from the gallery or the camera, with a preview, order, a caption and a text
 * alternative for each, and the progress of the upload while the post is sent.
 */
export function PhotoPicker({
  photos,
  disabled,
  problems,
  onAdd,
  onChange,
  onRemove,
  onMove,
}: {
  photos: PickedPhoto[];
  disabled: boolean;
  /** Files that were not added, with the reason (type or size). */
  problems: { name: string; reason: 'unsupported_media_type' | 'file_too_large' | 'too_many_photos' }[];
  onAdd: (files: File[]) => void;
  onChange: (key: number, patch: Partial<Pick<PickedPhoto, 'caption' | 'altText'>>) => void;
  onRemove: (key: number) => void;
  onMove: (key: number, by: -1 | 1) => void;
}) {
  const t = useTranslations('community');
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const full = photos.length >= MAX_POST_PHOTOS;
  const [dragging, setDragging] = useState(false);

  function picked(files: FileList | null) {
    if (files && files.length > 0) onAdd(Array.from(files));
  }

  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="text-sm font-medium">
        {t('composer.photos')}{' '}
        <span className="font-normal text-text-muted">
          {t('composer.photoCount', { count: photos.length, max: MAX_POST_PHOTOS })}
        </span>
      </legend>
      <div
        onDragOver={(event) => {
          if (full || disabled) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!full && !disabled) picked(event.dataTransfer.files);
        }}
        className={`mt-ease flex flex-col items-center gap-3 rounded-[20px] border-2 border-dashed px-4 py-6 text-center ${
          dragging ? 'border-accent bg-accent/15' : 'border-border bg-surface-muted/40'
        }`}
      >
        <Icon name="image" className="size-8 text-text-muted" />
        <p className="text-sm text-text-muted">{t('composer.dropHere')}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Icon name="image" className="size-4" />}
            disabled={full}
            onClick={() => gallery.current?.click()}
          >
            {t('composer.fromGallery')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Icon name="camera" className="size-4" />}
            disabled={full}
            onClick={() => camera.current?.click()}
          >
            {t('composer.fromCamera')}
          </Button>
          <input
            ref={gallery}
            type="file"
            accept={ACCEPT}
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              picked(event.target.files);
              event.target.value = '';
            }}
          />
          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              picked(event.target.files);
              event.target.value = '';
            }}
          />
        </div>
      </div>
      <p className="text-xs text-text-muted">{t('composer.photoHint')}</p>

      {problems.length > 0 ? (
        <ul role="alert" className="flex flex-col gap-1 text-sm font-medium text-critical-text">
          {problems.map((problem, index) => (
            <li key={`${problem.name}-${index}`}>
              {problem.name}: {t(`errors.${problem.reason}`)}
            </li>
          ))}
        </ul>
      ) : null}

      {photos.length > 0 ? (
        <ol className="flex flex-col gap-3">
          {photos.map((photo, index) => (
            <li
              key={photo.key}
              className="community-rise flex flex-col gap-3 community-card p-3 sm:flex-row"
            >
              <div className="relative size-28 shrink-0 self-center overflow-hidden rounded-2xl bg-surface-muted sm:self-start">
                <span className="absolute inset-0 flex items-center justify-center p-1 text-center text-xs break-all text-text-muted">
                  {photo.file.name}
                </span>
                <img
                  src={photo.previewUrl}
                  alt={t('composer.previewAlt', { index: index + 1 })}
                  className="relative size-full object-cover"
                  onError={(event) => {
                    // A format the browser cannot draw (HEIC): the file name stays visible.
                    event.currentTarget.style.display = 'none';
                  }}
                />
                <span className="absolute top-1 left-1 rounded-full bg-black/60 px-2 text-xs font-semibold text-white">
                  {index + 1}
                </span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Input
                  label={t('composer.caption')}
                  value={photo.caption}
                  maxLength={MAX_PHOTO_TEXT}
                  onChange={(event) => onChange(photo.key, { caption: event.target.value })}
                />
                <Input
                  label={t('composer.altText')}
                  hint={t('composer.altHint')}
                  value={photo.altText}
                  maxLength={MAX_PHOTO_TEXT}
                  onChange={(event) => onChange(photo.key, { altText: event.target.value })}
                />
                {photo.state === 'uploading' ? (
                  <div className="flex items-center gap-2">
                    <progress
                      max={100}
                      value={photo.progress}
                      aria-label={t('composer.uploading', { index: index + 1 })}
                      className="h-2 flex-1 overflow-hidden rounded-full accent-[var(--color-brand)]"
                    />
                    <span className="text-xs text-text-muted">{photo.progress}%</span>
                  </div>
                ) : null}
                {photo.state === 'done' ? (
                  <p className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                    <Icon name="check" className="size-3.5" />
                    {t('composer.uploaded')}
                  </p>
                ) : null}
                {photo.state === 'error' ? (
                  <p role="alert" className="text-sm font-medium text-critical-text">
                    {t('composer.photoFailed', { index: index + 1 })}{' '}
                    {t(`errors.${errorKey(photo.error)}`)}
                  </p>
                ) : null}
                <div className="flex items-center gap-1">
                  <RoundButton
                    label={t('composer.moveUp')}
                    icon={<Icon name="up" />}
                    disabled={index === 0}
                    onClick={() => onMove(photo.key, -1)}
                  />
                  <RoundButton
                    label={t('composer.moveDown')}
                    icon={<Icon name="down" />}
                    disabled={index === photos.length - 1}
                    onClick={() => onMove(photo.key, 1)}
                  />
                  <Button
                    variant="dangerSoft"
                    size="sm"
                    className="ml-auto"
                    icon={<Icon name="trash" className="size-4" />}
                    onClick={() => onRemove(photo.key)}
                  >
                    {t('composer.remove')}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </fieldset>
  );
}
