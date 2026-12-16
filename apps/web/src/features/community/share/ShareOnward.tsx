'use client';

import { Button, Callout, Dialog, SegmentedControl } from '@montaro/ui';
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

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
      <path d="m16 6-4-4-4 4" />
      <path d="M12 2v13" />
    </svg>
  );
}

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
        type="button"
        variant="secondary"
        onClick={() => {
          setPosted(null);
          setOpen(true);
        }}
      >
        <ShareIcon />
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
              <p className="rounded-control border border-border bg-surface-muted px-3 py-2">
                <span className="text-xs text-text-muted">{t(`place.${place.kind}`)} · </span>
                <strong>{place.name || t('unknown')}</strong>
              </p>
              <SegmentedControl
                label={t('share.how')}
                value={mode}
                onValueChange={(value) => setMode(value as Mode)}
                fullWidth
                options={[
                  { value: 'post', label: t('share.toCommunity') },
                  { value: 'chat', label: t('share.toChat') },
                ]}
              />
              {mode === 'chat' ? (
                <ShareChat place={place} userId={userId} />
              ) : posted ? (
                <div role="status">
                  <Callout variant="success" title={t('composer.posted')}>
                    <Link
                      href={`/community/posts/${encodeURIComponent(posted.id)}`}
                      className="font-semibold text-brand underline"
                    >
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
