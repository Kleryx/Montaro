'use client';

import { Callout, Checkbox } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';

import { putFile } from '@/features/photo-upload/api';
import { checkFile } from '@/features/photo-upload/validate';

import { requestPhotoUpload } from '../client';
import { PhotoPicker, type PickedPhoto } from '../PhotoPicker';

import { addJournalEntry, deleteJournalEntry, errorKey, fetchJournal, toursKey } from './api';
import { MAX_ENTRY_PHOTOS, MAX_NOTE_TEXT, type Tour } from './schemas';
import { Avatar } from '../shared';
import { Button, ConfirmDialog, fieldClass, Icon, QuietNote, SectionTitle } from '../ui';

function EntryForm({ tourId }: { tourId: string }) {
  const t = useTranslations('community-partners');
  const client = useQueryClient();
  const id = useId();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [problems, setProblems] = useState<
    { name: string; reason: 'unsupported_media_type' | 'file_too_large' | 'too_many_photos' }[]
  >([]);
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const nextKey = useRef(1);
  const latest = useRef<PickedPhoto[]>([]);
  latest.current = photos;
  useEffect(
    () => () => {
      for (const photo of latest.current) URL.revokeObjectURL(photo.previewUrl);
    },
    [],
  );

  function addFiles(files: File[]) {
    const accepted: PickedPhoto[] = [];
    const rejected: typeof problems = [];
    let room = MAX_ENTRY_PHOTOS - photos.length;
    for (const file of files) {
      const check = checkFile(file);
      if ('problem' in check) rejected.push({ name: file.name, reason: check.problem });
      else if (room <= 0) rejected.push({ name: file.name, reason: 'too_many_photos' });
      else {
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

  const patchPhoto = (key: number, patch: Partial<PickedPhoto>) =>
    setPhotos((old) => old.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  const empty = text.trim() === '' && photos.length === 0;
  const blocked = empty || (photos.length > 0 && !own);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (blocked || busy) return;
    void send();
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const ready: { photo: PickedPhoto; uploadId: string }[] = [];
      for (const photo of photos) {
        let uploadId = photo.uploadId;
        if (!uploadId) {
          const check = checkFile(photo.file);
          if ('problem' in check) throw new Error(check.problem);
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
      await addJournalEntry(tourId, {
        text: text.trim(),
        photos: ready.map(({ photo, uploadId }) => ({
          upload_id: uploadId,
          caption: photo.caption.trim() || null,
          alt_text: photo.altText.trim() || null,
          place: null,
          own_content: true as const,
        })),
      });
      setText('');
      for (const photo of photos) URL.revokeObjectURL(photo.previewUrl);
      setPhotos([]);
      setOwn(false);
      void client.invalidateQueries({ queryKey: [...toursKey, 'journal', tourId] });
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3" noValidate>
      <label htmlFor={`${id}-note`} className="text-sm font-medium">
        {t('journal.note')}
      </label>
      <textarea
        id={`${id}-note`}
        value={text}
        rows={3}
        maxLength={MAX_NOTE_TEXT}
        disabled={busy}
        onChange={(event) => setText(event.target.value)}
        className={fieldClass}
      />
      <PhotoPicker
        photos={photos}
        disabled={busy}
        problems={problems}
        onAdd={addFiles}
        onChange={(key, patch) => patchPhoto(key, patch)}
        onRemove={(key) => {
          const gone = photos.find((p) => p.key === key);
          if (gone) URL.revokeObjectURL(gone.previewUrl);
          setPhotos((old) => old.filter((p) => p.key !== key));
        }}
        onMove={(key, by) =>
          setPhotos((old) => {
            const from = old.findIndex((p) => p.key === key);
            const to = from + by;
            if (from === -1 || to < 0 || to >= old.length) return old;
            const next = [...old];
            const [item] = next.splice(from, 1);
            if (item) next.splice(to, 0, item);
            return next;
          })
        }
      />
      {photos.length > 0 ? (
        <Checkbox
          label={t('journal.ownContent')}
          checked={own}
          disabled={busy}
          onCheckedChange={(value) => setOwn(value === true)}
        />
      ) : null}
      {error ? (
        <Callout variant="critical" title={t('journal.failed')}>
          {t(`errors.${errorKey(error)}`)}
        </Callout>
      ) : null}
      <Button
        type="submit"
        className="self-end"
        loading={busy}
        disabled={blocked}
        icon={<Icon name="plus" className="size-[18px]" />}
      >
        {busy ? t('journal.adding') : t('journal.add')}
      </Button>
    </form>
  );
}

/** The shared journal of a tour: only the author and the accepted people see and write in it. */
export function Journal({ tour }: { tour: Tour }) {
  const t = useTranslations('community-partners');
  const client = useQueryClient();
  const key = [...toursKey, 'journal', tour.id] as const;
  const [deleting, setDeleting] = useState<string | null>(null);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchJournal(tour.id, signal),
    enabled: tour.journal_enabled,
  });
  const remove = useMutation({
    mutationFn: (entryId: string) => deleteJournalEntry(tour.id, entryId),
    onSuccess: () => {
      setDeleting(null);
      void client.invalidateQueries({ queryKey: key });
    },
  });

  if (!tour.journal_enabled) {
    return (
      <section className="flex flex-col gap-2">
        <SectionTitle level={3} icon="book" tone="tour">
        {t('journal.title')}
      </SectionTitle>
        <p className="text-sm text-text-muted">
          {tour.is_author ? t('journal.offAuthor') : t('journal.off')}
        </p>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle level={3} icon="book" tone="tour">
        {t('journal.title')}
      </SectionTitle>
      <p className="text-sm text-text-muted">{t('journal.intro')}</p>
      {query.isPending ? <p role="status">{t('loading')}</p> : null}
      {query.isError ? (
        <Callout variant="critical" title={t('journal.loadFailed')}>
          {t(`errors.${errorKey(query.error)}`)}
        </Callout>
      ) : null}
      {query.data && query.data.items.length === 0 ? (
        <QuietNote icon="book">{t('journal.empty')}</QuietNote>
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t('journal.deleteConfirm.title')}
        text={t('journal.deleteConfirm.text')}
        confirm={t('journal.delete')}
        cancel={t('author.keep')}
        pending={remove.isPending}
        error={
          remove.isError
            ? `${t('journal.deleteFailed')} ${t(`errors.${errorKey(remove.error)}`)}`
            : null
        }
        onConfirm={() => {
          if (deleting) remove.mutate(deleting);
        }}
      />
      <ul className="flex flex-col gap-3">
        {query.data?.items.map((entry) => (
          <li
            key={entry.id}
            className="community-rise community-inset flex list-none flex-col gap-2 p-4"
          >
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Avatar author={entry.author} size={28} />
              {entry.author.display_name || t('unknown')}
            </p>
            {entry.text ? <p className="whitespace-pre-line">{entry.text}</p> : null}
            {entry.photos.length > 0 ? (
              <ul className="grid grid-cols-2 gap-2">
                {entry.photos.map((photo) => (
                  <li
                    key={photo.id}
                    className="list-none overflow-hidden rounded-xl bg-surface-muted"
                  >
                    {photo.urls ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photo.urls.thumb_400}
                        alt={photo.alt_text ?? photo.caption ?? t('journal.photoAlt')}
                        className="w-full"
                      />
                    ) : (
                      <p className="p-2 text-xs text-text-muted">{t('journal.photoWaiting')}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {entry.mine || tour.is_author ? (
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                icon={<Icon name="trash" className="size-4" />}
                onClick={() => {
                  remove.reset();
                  setDeleting(entry.id);
                }}
              >
                {t('journal.delete')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <EntryForm tourId={tour.id} />
    </section>
  );
}
