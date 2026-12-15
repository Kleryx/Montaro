'use client';

import { Button } from '@montaro/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import { useAdminMe } from '@/features/admin-shell/session';
import { fetchPhotos, type Photo, photosKey } from '@/features/trail-photos/api';
import { PhotoCredit } from '@/features/trail-photos/PhotoCredit';

import { clearTrailCover, setTrailCover, type TrailDetail, trailKey } from './api';

const EDITOR_ROLES = ['editor', 'admin'];

/**
 * The cover photo of the trail (#638); its author and licence are behind the "i" (#749). Without a visible photo the cover is the
 * map of the trail itself (#750), never a generic image. Editors can pick one of the trail's photos.
 */
export function TrailCover({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const cover = trail.cover ?? null;
  const me = useAdminMe();
  const isEditor = (me.data?.roles ?? []).some(
    (role) => EDITOR_ROLES.includes(role.role) && !role.scope,
  );

  // Without a photo the page already shows the trail's map, so a second, static one is left out.
  if (!cover && !isEditor) return null;

  return (
    <section aria-label={t('cover.label')} className="flex flex-col gap-2">
      {cover ? (
        <figure className="m-0">
          <div className="relative">
            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-md bg-surface-muted">
              <Image
                src={cover.urls.medium_1024}
                alt={cover.alt_text ?? t('cover.alt', { name: trail.name })}
                fill
                priority
                sizes="(min-width: 768px) 26rem, 100vw"
                className="object-cover"
              />
            </div>
            <PhotoCredit credit={cover.credit} uploaderName={cover.author.display_name} />
          </div>
        </figure>
      ) : null}
      {isEditor ? <CoverPicker trail={trail} /> : null}
    </section>
  );
}

/** For editors: the trail's visible photos; a click makes one the cover. */
function CoverPicker({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photos = useQuery({
    queryKey: [...photosKey('trail', trail.id), 'cover-picker'],
    queryFn: ({ signal }) => fetchPhotos('trail', trail.id, null, signal),
    enabled: open,
  });
  const visible = (photos.data?.items ?? []).filter(
    (photo) => photo.status === 'visible' && photo.urls,
  );
  const current = trail.cover ?? null;

  // The cover changes on the page at once; the request runs behind it. Only the last click
  // counts, and a failed save puts the previous cover back.
  const latest = useRef(0);
  const writeCover = (cover: TrailDetail['cover']) =>
    queryClient.setQueryData<TrailDetail>(trailKey(trail.slug), (old) =>
      old ? { ...old, cover } : old,
    );
  const run = async (
    optimistic: TrailDetail['cover'] | undefined,
    action: () => Promise<TrailDetail['cover']>,
  ) => {
    const request = ++latest.current;
    const previous = current;
    setBusy(true);
    setError(null);
    if (optimistic !== undefined) writeCover(optimistic);
    try {
      const saved = await action();
      if (request === latest.current) writeCover(saved);
    } catch {
      if (request === latest.current) {
        writeCover(previous);
        setError(t('cover.error'));
      }
    } finally {
      if (request === latest.current) setBusy(false);
    }
  };

  const choose = (photo: Photo) => {
    if (!photo.urls || current?.photo_id === photo.id) return;
    void run(
      {
        photo_id: photo.id,
        urls: photo.urls,
        alt_text: photo.alt_text,
        author: photo.author,
        chosen: true,
        credit: photo.credit ?? null,
      },
      () => setTrailCover(trail.slug, photo.id),
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t('cover.change')}
        </Button>
        {current?.chosen ? (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void run(undefined, () => clearTrailCover(trail.slug))}
          >
            {t('cover.automatic')}
          </Button>
        ) : null}
      </div>
      {open ? (
        photos.isPending ? (
          <p role="status" className="text-sm text-text-muted">
            {t('cover.loading')}
          </p>
        ) : photos.isError ? (
          <p role="alert" className="text-sm text-critical">
            {t('cover.loadError')}
          </p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-text-muted">{t('cover.none')}</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2" aria-label={t('cover.pick')}>
            {visible.map((photo) => {
              const selected = current?.photo_id === photo.id;
              return (
                <li key={photo.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => choose(photo)}
                    className={`relative block w-full overflow-hidden rounded-md border-2 transition-[border-color,opacity] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                      selected ? 'border-brand' : 'border-transparent hover:border-border-strong'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage */}
                    <img
                      src={photo.urls?.thumb_400}
                      alt={
                        photo.alt_text ?? t('cover.photoBy', { name: photo.author.display_name })
                      }
                      loading="lazy"
                      decoding="async"
                      className="aspect-square w-full object-cover"
                    />
                    {selected && busy ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-xs text-white"
                      >
                        {t('cover.saving')}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-critical">
          {error}
        </p>
      ) : null}
    </div>
  );
}
