'use client';

import { Callout, Dialog } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link, usePathname } from '@/i18n/navigation';

import { communityKey } from '../client';
import { CommunityGate } from '../CommunityPage';
import { Composer } from '../Composer';
import type { Post } from '../schemas';
import { Button, Icon } from '../ui';

/**
 * "Post in the community" on the page of one of the user's own activities. The author picks what
 * is shown (statistics, the generalized map; photos are added in the form) and is told what
 * becomes public. Activities imported from Strava are refused by the API, so the button explains
 * that instead of opening a form that cannot succeed. Nothing is posted without the final button.
 */
export function ShareActivity({
  activity,
}: {
  activity: { id: string; name: string; source: string };
}) {
  const t = useTranslations('community');
  const client = useQueryClient();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [posted, setPosted] = useState<Post | null>(null);

  if (activity.source === 'strava') {
    return <p className="text-sm text-text-muted">{t('share.stravaBlocked')}</p>;
  }

  return (
    <>
      <Button
        icon={<Icon name="share" className="size-[18px]" />}
        type="button"
        variant="secondary"
        className="self-start"
        onClick={() => {
          setPosted(null);
          setOpen(true);
        }}
      >
        {t('share.postActivity')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('share.activityTitle')}
        description={t('share.activityDescription')}
        closeLabel={t('composer.close')}
        size="lg"
      >
        <CommunityGate next={pathname}>
          {() =>
            posted ? (
              <div role="status">
                <Callout variant="success" title={t('composer.posted')}>
                  <Link
                    href={`/community/posts/${encodeURIComponent(posted.id)}`}
                    className="inline-flex items-center gap-1 font-semibold text-brand underline"
                  >
                    <Icon name="eye" className="size-4" />
                    {t('composer.viewPost')}
                  </Link>
                </Callout>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <Callout variant="warning" title={t('share.publicTitle')}>
                  <ul className="list-disc pl-5">
                    <li>{t('share.public.day')}</li>
                    <li>{t('share.public.stats')}</li>
                    <li>{t('share.public.map')}</li>
                    <li>{t('share.public.photos')}</li>
                    <li>{t('share.public.audience')}</li>
                  </ul>
                </Callout>
                <Composer
                  preset={{ kind: 'activity', activity: { id: activity.id, name: activity.name } }}
                  onPosted={(post) => {
                    setPosted(post);
                    void client.invalidateQueries({ queryKey: communityKey });
                  }}
                />
              </div>
            )
          }
        </CommunityGate>
      </Dialog>
    </>
  );
}
