'use client';

import { Button, Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { PhotoUpload } from '@/features/photo-upload/PhotoUpload';
import { fetchTrail, trailKey } from '@/features/trail-page/api';
import { Link } from '@/i18n/navigation';

export interface PhotoInviteProps {
  activityId: string;
  trail: { slug: string; name: string };
  onDismiss: () => void;
}

/**
 * Shown after an activity on a known trail was saved: a quiet invitation to add a photo of the
 * trail. Nothing is sent unless the user takes part; the photo location stays off by default.
 */
export function PhotoInvite({ activityId, trail, onDismiss }: PhotoInviteProps) {
  const t = useTranslations('activities');
  const [adding, setAdding] = useState(false);
  const detail = useQuery({
    queryKey: trailKey(trail.slug),
    queryFn: ({ signal }) => fetchTrail(trail.slug, signal),
    enabled: adding,
  });

  return (
    <div className="flex w-full flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <p role="status" className="font-medium">
        {t('photoInvite.saved', { trail: trail.name })}
      </p>
      {adding ? (
        detail.data ? (
          <PhotoUpload
            target={{ type: 'trail', id: detail.data.id }}
            onClose={() => setAdding(false)}
          />
        ) : detail.isError ? (
          <Callout variant="critical" title={t('photoInvite.failed')}>
            {t('photoInvite.failedBody')}
          </Callout>
        ) : (
          <p className="text-sm text-text-muted">{t('photoInvite.loading')}</p>
        )
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={() => setAdding(true)}>
            {t('photoInvite.add')}
          </Button>
          <Button type="button" variant="ghost" onClick={onDismiss}>
            {t('photoInvite.dismiss')}
          </Button>
        </div>
      )}
      <Link href={`/activities/${activityId}`} className="w-fit text-sm underline">
        {t('photoInvite.open')}
      </Link>
    </div>
  );
}
