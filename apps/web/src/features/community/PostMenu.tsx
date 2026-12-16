'use client';

import { Dialog, IconButton, MoreIcon } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { FlagButton } from '@/features/flag-content/FlagButton';
import { useRouter } from '@/i18n/navigation';

import { communityKey, deletePost, errorKey, postKey } from './client';
import { useCopyPostLink } from './postLink';
import { MuteButton } from './safety/SafetyActions';
import type { Post } from './schemas';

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
  const copy = useCopyPostLink(post.id);
  const remove = useMutation({
    mutationFn: () => deletePost(post.id),
    onSuccess: () => {
      setOpen(false);
      client.removeQueries({ queryKey: postKey(post.id) });
      void client.invalidateQueries({ queryKey: communityKey });
      if (detail) router.push('/community');
    },
  });
  const failure = remove.error;

  return (
    <>
      <IconButton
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
        <div className="flex flex-col items-start gap-1">
          <button
            type="button"
            onClick={() => void copy.copy()}
            className="mt-press min-h-11 rounded-control px-3 text-left font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus"
          >
            {t('post.copyLink')}
          </button>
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
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(t('post.confirmDelete'))) remove.mutate();
              }}
              className="mt-press min-h-11 rounded-control px-3 text-left font-medium text-critical-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60"
            >
              {remove.isPending ? t('post.deleting') : t('post.delete')}
            </button>
          ) : null}
          {failure ? (
            <p role="alert" className="px-3 text-sm font-medium text-critical-text">
              {t('post.deleteFailed')} {t(`errors.${errorKey(failure)}`)}
            </p>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
