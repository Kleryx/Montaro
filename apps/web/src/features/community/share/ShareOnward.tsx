'use client';

import { Callout, Dialog } from '@montaro/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link, usePathname } from '@/i18n/navigation';

import { communityKey } from '../client';
import { CommunityGate } from '../CommunityPage';
import { Composer } from '../Composer';
import type { PickedPlace } from '../PlacePicker';
import type { Post } from '../schemas';
import { ShareChat } from './ShareChat';
import { Button, Choices, Icon } from '../ui';

type Mode = 'post' | 'chat';

/**
 * "Send onward" on a trail, peak or hut page. Opens a form with the item already attached: post
 * it in the community, or send it to a chat. Nothing is posted or sent unless the person presses
 * the final button. The form needs an account; signed-out visitors are offered log-in.
 */
export function ShareOnward({ place }: { place: PickedPlace }) {
  const t = useTranslations('community');
  const client = useQueryClient();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('post');
  const [posted, setPosted] = useState<Post | null>(null);

  function onPosted(post: Post) {
    setPosted(post);
    void client.invalidateQueries({ queryKey: communityKey });
  }

  return (
    <>
      <Button
        icon={<Icon name="share" className="size-5" />}
        type="button"
        variant="secondary"
        onClick={() => {
          setPosted(null);
          setOpen(true);
        }}
      >
        {t('share.button')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('share.title')}
        description={t('share.description')}
        closeLabel={t('composer.close')}
        size="lg"
      >
        <CommunityGate next={pathname}>
          {(userId) => (
            <div className="flex flex-col gap-4">
              <p className="community-inset px-4 py-3">
                <span className="text-xs text-text-muted">{t(`place.${place.kind}`)} · </span>
                <strong>{place.name || t('unknown')}</strong>
              </p>
              <Choices<Mode>
                label={t('share.how')}
                value={mode}
                onValueChange={setMode}
                options={[
                  { value: 'post', label: t('share.toCommunity'), icon: 'mountain', tone: 'trail' },
                  { value: 'chat', label: t('share.toChat'), icon: 'chat', tone: 'chat' },
                ]}
              />
              {mode === 'chat' ? (
                <ShareChat place={place} userId={userId} />
              ) : posted ? (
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
                <Composer
                  onPosted={onPosted}
                  preset={{ kind: place.kind === 'trail' ? 'trail' : 'question', place }}
                />
              )}
            </div>
          )}
        </CommunityGate>
      </Dialog>
    </>
  );
}
