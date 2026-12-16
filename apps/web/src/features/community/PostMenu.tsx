'use client';

import { Dialog, MoreIcon } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';
import { useRouter } from '@/i18n/navigation';

import { communityKey, deletePost, errorKey, postKey } from './client';
import { useCopyPostLink } from './postLink';
import { MuteButton } from './safety/SafetyActions';
import type { Post } from './schemas';
import { Button, ConfirmDialog, Icon, RoundButton } from './ui';

/** The "⋯" menu of a post: copy the link, report, mute, and delete for the author. */
export function PostMenu({
  post,
  mine,
  detail,
}: {
  post: Post;
  mine: boolean;
  detail: boolean;
}) {
  const t = useTranslations('community');
  const router = useRouter();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const copy = useCopyPostLink(post.id);
  const remove = useMutation({
    mutationFn: () => deletePost(post.id),
    onSuccess: () => {
      setConfirming(false);
      client.removeQueries({ queryKey: postKey(post.id) });
      void client.invalidateQueries({ queryKey: communityKey });
      if (detail) router.push('/community');
    },
  });
  const failure = remove.error;

  return (
    <>
      <RoundButton
        label={t('post.menu')}
        icon={<MoreIcon />}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t('post.menuTitle')}
        closeLabel={t('post.close')}
      >
        <div className="community-menu flex flex-col gap-1">
          <Button variant="ghost" icon={<Icon name="link" />} onClick={() => void copy.copy()}>
            {t('post.copyLink')}
          </Button>
          <p
            role="status"
            className={copy.state === 'idle' ? 'sr-only' : 'px-3 text-sm text-text-muted'}
          >
            {copy.state === 'copied'
              ? t('post.linkCopied')
              : copy.state === 'failed'
                ? t('post.shareFailed')
                : ''}
          </p>
          {mine ? null : <FlagButton target={{ type: 'post', id: post.id }} />}
          {mine ? null : <MuteButton scope="post" targetId={post.id} />}
          {mine ? (
            <Button
              variant="ghost"
              className="community-menu-danger"
              icon={<Icon name="trash" />}
              onClick={() => {
                setOpen(false);
                remove.reset();
                setConfirming(true);
              }}
            >
              {t('post.delete')}
            </Button>
          ) : null}
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('post.deleteTitle')}
        text={t('post.deleteText')}
        confirm={remove.isPending ? t('post.deleting') : t('post.delete')}
        cancel={t('comments.cancel')}
        pending={remove.isPending}
        error={failure ? `${t('post.deleteFailed')} ${t(`errors.${errorKey(failure)}`)}` : null}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
