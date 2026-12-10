'use client';

import { Button } from '@montaro/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { useAdminMe } from '@/features/admin-shell/session';
import { TrailMapCover } from '@/features/trail-card/TrailMapCover';
import { fetchPhotos, photosKey } from '@/features/trail-photos/api';
import { useRouter } from '@/i18n/navigation';

import { clearTrailCover, setTrailCover, type TrailDetail, trailKey } from './api';

const EDITOR_ROLES = ['editor', 'admin'];

/**
 * The cover photo of the trail (#638), with its author. Without a visible photo the cover is the
 * map of the trail itself (#750), never a generic image. Editors can pick one of the trail's photos.
 */
export function TrailCover({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const cover = trail.cover ?? null;
  const me = useAdminMe();
  const isEditor = (me.data?.roles ?? []).some(
    (role) => EDITOR_ROLES.includes(role.role) && !role.scope,
  );

  return (
    <section aria-label={t('cover.label')} className="flex flex-col gap-2">
      {cover ? (
        <figure className="m-0 flex flex-col gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage */}
          <img
            src={cover.urls.medium_1024}
            srcSet={`${cover.urls.medium_1024} 1024w, ${cover.urls.large_2048} 2048w`}
            sizes="(min-width: 768px) 26rem, 100vw"
            alt={cover.alt_text ?? t('cover.alt', { name: trail.name })}
            className="aspect-[4/3] w-full rounded-md object-cover"
          />
          <figcaption className="text-xs text-text-muted">
            {cover.author.display_name
              ? t('cover.author', { name: cover.author.display_name })
              : t('cover.authorUnknown')}
          </figcaption>
        </figure>
      ) : (
        <div className="aspect-[4/3] w-full overflow-hidden rounded-md">
          <TrailMapCover trail={trail} slug={trail.slug} name={trail.name} size="medium" />
        </div>
      )}
      {isEditor ? <CoverPicker trail={trail} /> : null}
    </section>
  );
}

/** For editors: the trail's visible photos; a click makes one the cover. */
function CoverPicker({ trail }: { trail: TrailDetail }) {
  const t = useTranslations('trail-page');
  const queryClient = useQueryClient();
  const router = useRouter();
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

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: trailKey(trail.slug) });
      router.refresh();
    } catch {
      setError(t('cover.error'));
    } finally {
      setBusy(false);
    }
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
            onClick={() => run(() => clearTrailCover(trail.slug))}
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
                    disabled={busy}
                    aria-pressed={selected}
                    onClick={() => run(() => setTrailCover(trail.slug, photo.id))}
                    className={`block w-full overflow-hidden rounded-md border-2 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                      selected ? 'border-brand' : 'border-transparent'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a photo from our own media storage */}
                    <img
                      src={photo.urls?.thumb_400}
                      alt={photo.alt_text ?? t('cover.photoBy', { name: photo.author.display_name })}
                      loading="lazy"
                      className="aspect-square w-full object-cover"
                    />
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
