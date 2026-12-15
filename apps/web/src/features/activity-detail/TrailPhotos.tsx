'use client';

import { Button } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { fetchTrail, trailKey } from '@/features/trail-page/api';
import { PhotoGallery } from '@/features/trail-photos/PhotoGallery';
import { Link } from '@/i18n/navigation';

/**
 * Photos of the trail of an activity (#1298): the person was on this trail, so from the activity
 * they can add photos of it at any time, not only right after the import (`PhotoInvite`). The
 * photos go to the trail's gallery, after moderation; their location stays off by default.
 */
export function TrailPhotos({ trail }: { trail: { slug: string; name: string } }) {
  const t = useTranslations('activities.trailPhotos');
  const photos = useTranslations('photos');
  const detail = useQuery({
    queryKey: trailKey(trail.slug),
    queryFn: ({ signal }) => fetchTrail(trail.slug, signal),
    staleTime: 5 * 60_000,
  });

  return (
    <section
      aria-labelledby="activity-trail-photos"
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 md:p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="activity-trail-photos" className="text-xl font-semibold">
          {t('title', { trail: trail.name })}
        </h2>
        <p className="text-text-muted">{t('intro')}</p>
        <Link href={`/trails/${trail.slug}`} className="w-fit text-sm underline">
          {t('openTrail')}
        </Link>
      </div>

      {detail.isPending ? (
        <p role="status" className="text-sm text-text-muted">
          {t('loading')}
        </p>
      ) : null}
      {detail.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p>{t('failed')}</p>
          <Button type="button" variant="secondary" onClick={() => void detail.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : null}
      {detail.data ? (
        <PhotoGallery
          targetType="trail"
          targetId={detail.data.id}
          headingId="activity-trail-gallery"
          fallbackAlt={photos('gallery.noDescription')}
          trailParts={detail.data.geometry?.coordinates}
          canAdd
        />
      ) : null}
    </section>
  );
}
