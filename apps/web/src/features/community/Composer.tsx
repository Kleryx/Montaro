'use client';

import { Button, Callout, Checkbox, Select } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';

import { putFile } from '@/features/photo-upload/api';
import { ApiError } from '@/lib/api';
import { checkFile } from '@/features/photo-upload/validate';

import {
  type CreatePostBody,
  createPost,
  errorKey,
  fetchMyActivities,
  requestPhotoUpload,
} from './client';
import { PhotoPicker, type PickedPhoto } from './PhotoPicker';
import { RulesGate } from './safety/RulesGate';
import { type PickedPlace, PlacePicker } from './PlacePicker';
import { MAX_POST_PHOTOS, MAX_POST_TEXT, type Post } from './schemas';

type Kind = 'trail' | 'conditions' | 'question' | 'activity';

/** What a form opened from another page starts with (a trail, a peak, a hut or an activity). */
export interface ComposerPreset {
  kind: Kind;
  place?: PickedPlace;
  activity?: { id: string; name: string };
}
const KINDS: Kind[] = ['trail', 'conditions', 'question', 'activity'];

/** Errors that mean a photo has to go up again. */
const REUPLOAD = new Set(['photo_rejected', 'upload_not_found', 'upload_failed']);

function ActivityChoice({
  activityId,
  onChange,
}: {
  activityId: string;
  onChange: (id: string) => void;
}) {
  const t = useTranslations('community');
  const query = useQuery({
    queryKey: ['community', 'my-activities'],
    queryFn: ({ signal }) => fetchMyActivities(signal),
  });
  if (query.isPending) {
    return (
      <p role="status" className="text-sm text-text-muted">
        {t('composer.activitiesLoading')}
      </p>
    );
  }
  if (query.isError) {
    return (
      <p role="alert" className="text-sm font-medium text-critical-text">
        {t('composer.activitiesFailed')}
      </p>
    );
  }
  const items = query.data.items;
  if (items.length === 0) {
    return <p className="text-sm text-text-muted">{t('composer.noActivities')}</p>;
  }
  return (
    <Select
      label={t('composer.activity')}
      value={activityId}
      onValueChange={onChange}
      placeholder={t('composer.activityPlaceholder')}
      options={items.map((item) => ({ value: item.id, label: item.name }))}
    />
  );
}

/**
 * "Post": text, a trail, peak or hut, an activity (only what the author turns on is shared) and
 * up to 10 photos. Nothing is posted or shown as posted until the API says so.
 */
export function Composer({
  onPosted,
  preset,
}: {
  onPosted: (post: Post) => void;
  preset?: ComposerPreset;
}) {
  const t = useTranslations('community');
  const id = useId();
  const [kind, setKind] = useState<Kind>(preset?.kind ?? 'trail');
  const [text, setText] = useState('');
  const [place, setPlace] = useState<PickedPlace | null>(preset?.place ?? null);
  const [activityId, setActivityId] = useState(preset?.activity?.id ?? '');
  const [showMap, setShowMap] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'followers'>('followers');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [problems, setProblems] = useState<
    { name: string; reason: 'unsupported_media_type' | 'file_too_large' | 'too_many_photos' }[]
  >([]);
  const [ownContent, setOwnContent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const nextKey = useRef(1);
  const latest = useRef<PickedPhoto[]>([]);
  latest.current = photos;

  // Previews are addresses held by the browser: let them go when the form closes.
  useEffect(
    () => () => {
      for (const photo of latest.current) URL.revokeObjectURL(photo.previewUrl);
    },
    [],
  );

  function addFiles(files: File[]) {
    const accepted: PickedPhoto[] = [];
    const rejected: typeof problems = [];
    let room = MAX_POST_PHOTOS - photos.length;
    for (const file of files) {
      const check = checkFile(file);
      if ('problem' in check) {
        rejected.push({ name: file.name, reason: check.problem });
      } else if (room <= 0) {
        rejected.push({ name: file.name, reason: 'too_many_photos' });
      } else {
        room -= 1;
        accepted.push({
          key: nextKey.current++,
          file,
          previewUrl: URL.createObjectURL(file),
          caption: '',
          altText: '',
          uploadId: null,
          state: 'ready',
          progress: 0,
          error: null,
        });
      }
    }
    setProblems(rejected);
    if (accepted.length > 0) setPhotos((old) => [...old, ...accepted]);
  }

  function patchPhoto(key: number, patch: Partial<PickedPhoto>) {
    setPhotos((old) => old.map((photo) => (photo.key === key ? { ...photo, ...patch } : photo)));
  }

  function removePhoto(key: number) {
    const gone = photos.find((photo) => photo.key === key);
    if (gone) URL.revokeObjectURL(gone.previewUrl);
    setPhotos((old) => old.filter((photo) => photo.key !== key));
  }

  function movePhoto(key: number, by: -1 | 1) {
    setPhotos((old) => {
      const from = old.findIndex((photo) => photo.key === key);
      const to = from + by;
      if (from === -1 || to < 0 || to >= old.length) return old;
      const next = [...old];
      const [item] = next.splice(from, 1);
      if (item) next.splice(to, 0, item);
      return next;
    });
  }

  const needsText = kind === 'conditions' || kind === 'question';
  const textMissing = needsText && text.trim().length === 0;
  const placeMissing = kind === 'trail' && place === null;
  const activityMissing = kind === 'activity' && activityId === '';
  const ownMissing = photos.length > 0 && !ownContent;
  const blocked = textMissing || placeMissing || activityMissing || ownMissing;

  async function submit() {
    if (blocked || busy) return;
    setBusy(true);
    setError(null);
    const ready: { photo: PickedPhoto; uploadId: string }[] = [];
    try {
      for (const photo of photos) {
        let uploadId = photo.uploadId;
        if (!uploadId) {
          const check = checkFile(photo.file);
          if ('problem' in check) throw new ApiError(check.problem, 0, check.problem);
          patchPhoto(photo.key, { state: 'uploading', progress: 0, error: null });
          const ticket = await requestPhotoUpload({ type: check.type, size: photo.file.size });
          await putFile(ticket.upload_url, photo.file, check.type, (progress) =>
            patchPhoto(photo.key, { progress }),
          );
          uploadId = ticket.upload_id;
          patchPhoto(photo.key, { uploadId, state: 'done', progress: 100 });
        }
        ready.push({ photo, uploadId });
      }
    } catch (failure) {
      // The photo that was going up is the first one without an upload id.
      const failed = photos.find((photo) => !ready.some((r) => r.photo.key === photo.key));
      if (failed) patchPhoto(failed.key, { state: 'error', error: failure });
      setError(failure);
      setBusy(false);
      return;
    }

    // The place of the photos is the one the author picked for the post, never read from the file.
    const photoPlace = place && kind !== 'activity' ? { kind: place.kind, id: place.id } : null;
    const body: CreatePostBody = {
      type: kind,
      text: text.trim(),
      ref:
        kind === 'activity'
          ? { kind: 'activity', id: activityId }
          : place
            ? { kind: place.kind, id: place.id }
            : null,
      visibility,
      ...(kind === 'activity'
        ? { share: { show_map: showMap, show_stats: showStats, show_photos: false, photo_ids: [] } }
        : {}),
      photos: ready.map(({ photo, uploadId }) => ({
        upload_id: uploadId,
        caption: photo.caption.trim() || null,
        alt_text: photo.altText.trim() || null,
        place: photoPlace,
        own_content: true as const,
      })),
    };
    try {
      const post = await createPost(body);
      setBusy(false);
      onPosted(post);
    } catch (failure) {
      if (REUPLOAD.has(errorKey(failure))) {
        setPhotos((old) =>
          old.map((photo) => ({ ...photo, uploadId: null, state: 'ready', progress: 0 })),
        );
      }
      setError(failure);
      setBusy(false);
    }
  }

  const textId = `${id}-text`;
  return (
    <RulesGate>
      {(requestRules) => (
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (blocked || busy) return;
            // The API refuses a first post until the community rules are accepted (#1395).
            requestRules(() => void submit());
          }}
          className="flex flex-col gap-4"
          noValidate
        >
          <Select
            label={t('composer.kind')}
            value={kind}
            onValueChange={(value) => {
              setKind(value as Kind);
              if (value === 'activity') setPlace(null);
            }}
            options={KINDS.map((value) => ({ value, label: t(`composer.kinds.${value}`) }))}
            disabled={busy || preset?.kind === 'activity'}
          />

          {kind === 'activity' ? (
            <>
              {preset?.activity ? (
                <p className="rounded-control border border-border bg-surface-muted px-3 py-2">
                  <span className="text-xs text-text-muted">{t('composer.activity')} · </span>
                  <strong>{preset.activity.name}</strong>
                </p>
              ) : (
                <ActivityChoice activityId={activityId} onChange={setActivityId} />
              )}
              <fieldset className="flex flex-col gap-2" disabled={busy}>
                <legend className="text-sm font-medium">{t('composer.shareWhat')}</legend>
                <Checkbox
                  label={t('composer.shareStats')}
                  checked={showStats}
                  onCheckedChange={(value) => setShowStats(value === true)}
                />
                <Checkbox
                  label={t('composer.shareMap')}
                  checked={showMap}
                  onCheckedChange={(value) => setShowMap(value === true)}
                />
                <p className="text-xs text-text-muted">{t('composer.sharePrivacy')}</p>
              </fieldset>
            </>
          ) : (
            <PlacePicker
              value={place}
              onChange={setPlace}
              onlyTrails={kind === 'trail'}
              required={kind === 'trail'}
              label={t(kind === 'trail' ? 'composer.trail' : 'composer.placeOptional')}
            />
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor={textId} className="text-sm font-medium">
              {t('composer.text')}
              {needsText ? <span className="text-critical-text"> *</span> : null}
            </label>
            <textarea
              id={textId}
              value={text}
              maxLength={MAX_POST_TEXT}
              rows={4}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
              placeholder={t(`composer.placeholders.${kind}`)}
              className="mt-ease min-h-28 w-full rounded-control border-[1.5px] border-border-strong bg-surface p-3 text-base text-text hover:border-text-muted focus-visible:outline-2 focus-visible:outline-focus"
            />
            <p
              className={`text-right text-xs ${text.length >= MAX_POST_TEXT * 0.9 ? 'font-medium text-critical-text' : 'text-text-muted'}`}
            >
              {text.length}/{MAX_POST_TEXT}
            </p>
          </div>

          <PhotoPicker
            photos={photos}
            disabled={busy}
            problems={problems}
            onAdd={addFiles}
            onChange={(key, patch) => patchPhoto(key, patch)}
            onRemove={removePhoto}
            onMove={movePhoto}
          />
          {photos.length > 0 ? (
            <Checkbox
              label={t('composer.ownContent')}
              checked={ownContent}
              disabled={busy}
              onCheckedChange={(value) => setOwnContent(value === true)}
            />
          ) : null}

          <Select
            label={t('composer.visibility')}
            value={visibility}
            onValueChange={(value) => setVisibility(value as 'public' | 'followers')}
            options={[
              { value: 'followers', label: t('visibility.followers') },
              { value: 'public', label: t('visibility.public') },
            ]}
            hint={t(`composer.visibilityHint.${visibility}`)}
            disabled={busy}
          />

          {error ? (
            <Callout variant="critical" title={t('composer.failed')}>
              {t(`errors.${errorKey(error)}`)}
            </Callout>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-text-muted" role="status">
              {blocked && !busy
                ? textMissing
                  ? t('composer.needText')
                  : placeMissing
                    ? t('composer.needTrail')
                    : activityMissing
                      ? t('composer.needActivity')
                      : t('composer.needOwn')
                : busy
                  ? t('composer.posting')
                  : ''}
            </p>
            <Button
              type="submit"
              size="lg"
              className="min-w-40"
              disabled={blocked || busy}
              icon={
                busy ? (
                  <svg
                    viewBox="0 0 24 24"
                    className="size-5 motion-safe:animate-spin"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                  >
                    <path d="M12 3a9 9 0 1 0 9 9" />
                  </svg>
                ) : undefined
              }
            >
              {busy ? t('composer.posting') : t('composer.submit')}
            </Button>
          </div>
        </form>
      )}
    </RulesGate>
  );
}
