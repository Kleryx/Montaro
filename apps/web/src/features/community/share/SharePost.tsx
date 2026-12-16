'use client';

import { Input, Sheet, type SheetSnap } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  type Conversation,
  conversationsKey,
  listConversations,
  MAX_MESSAGE,
  messagesKey,
  sendMessage,
} from '../messages/api';
import { postUrl, useCopyPostLink } from '../postLink';
import type { Post } from '../schemas';
import { Button, Icon } from '../ui';

function errorMessageKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'rate_limited') return 'rateLimited';
    if (error.code === 'message_not_allowed') return 'notAllowed';
    if (error.code === 'share_limit_reached') return 'shareLimit';
    if (error.status === 403) return 'forbidden';
  }
  return 'failed';
}

/** Sends the post, as a link in the text, to a chat the person already has. Nothing goes before the tap. */
function SendToChat({ post, userId }: { post: Post; userId: string }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const client = useQueryClient();
  const [note, setNote] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const chats = useQuery({
    queryKey: conversationsKey,
    queryFn: ({ signal }) => listConversations(signal),
  });

  const send = useMutation({
    mutationFn: (conversation: Conversation) => {
      const trimmed = note.trim();
      const line = `${t('share.postText', { name: post.author.display_name })}: ${postUrl(post.id, locale)}`;
      return sendMessage(conversation.id, {
        text: `${trimmed ? `${trimmed}\n` : ''}${line}`,
        attachment: null,
        join: false,
      });
    },
    onSuccess: (_message, conversation) => {
      setSentTo(conversation.id);
      void client.invalidateQueries({ queryKey: messagesKey(conversation.id) });
      void client.invalidateQueries({ queryKey: conversationsKey });
    },
  });

  const label = (conversation: Conversation) =>
    conversation.title ??
    conversation.club?.name ??
    conversation.members
      .filter((member) => member.id !== userId)
      .map((member) => member.display_name)
      .join(', ');

  if (chats.isPending) {
    return (
      <p role="status" className="text-sm text-text-muted">
        {t('share.chatsLoading')}
      </p>
    );
  }
  if (chats.isError) {
    return (
      <p role="alert" className="text-sm font-medium text-critical-text">
        {t('share.chatsFailed')}
      </p>
    );
  }
  const writable = chats.data.items.filter((conversation) => conversation.can_write);
  if (writable.length === 0) return <p className="text-sm text-text-muted">{t('share.noChats')}</p>;

  return (
    <div className="flex flex-col gap-3">
      <Input
        label={t('share.note')}
        value={note}
        maxLength={Math.min(MAX_MESSAGE - 400, 600)}
        onChange={(event) => setNote(event.target.value)}
      />
      <ul className="flex max-h-64 flex-col gap-2 p-0.5 overflow-y-auto">
        {writable.map((conversation) => (
          <li key={conversation.id}>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              icon={<Icon name="send" className="size-[18px]" />}
              loading={send.isPending && send.variables?.id === conversation.id}
              disabled={send.isPending}
              onClick={() => send.mutate(conversation)}
            >
              <span className="min-w-0 flex-1 truncate text-left">
                {label(conversation) || t('unknown')}
              </span>
              {sentTo === conversation.id && send.isSuccess ? (
                <span className="inline-flex items-center gap-1 text-sm text-text-muted">
                  <Icon name="check" className="size-4" />
                  {t('share.sent')}
                </span>
              ) : null}
            </Button>
          </li>
        ))}
      </ul>
      {send.isError ? (
        <p role="alert" className="text-sm font-medium text-critical-text">
          {t(`share.chatErrors.${errorMessageKey(send.error)}`)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The share sheet of a post: a bottom sheet on a phone, a side panel on a desktop. A post that is
 * not public goes nowhere outside the people who can already see it: only its link can be copied,
 * and the sheet says why.
 */
export function SharePost({
  post,
  userId,
  open,
  onOpenChange,
}: {
  post: Post;
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('community');
  const locale = useLocale();
  const [snap, setSnap] = useState<SheetSnap>(50);
  const copy = useCopyPostLink(post.id);
  const isPublic = post.visibility === 'public';
  const [nativeShare, setNativeShare] = useState(false);
  const [deviceFailed, setDeviceFailed] = useState(false);
  useEffect(() => setNativeShare(typeof navigator.share === 'function'), []);

  async function shareOnDevice() {
    setDeviceFailed(false);
    try {
      await navigator.share({ url: postUrl(post.id, locale), title: t('post.shareTitle') });
    } catch (error) {
      // The person closing the share sheet is not an error.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setDeviceFailed(true);
    }
  }

  return (
    <Sheet
      modal
      title={t('share.postTitle')}
      open={open}
      onOpenChange={onOpenChange}
      snap={snap}
      onSnapChange={setSnap}
      expandLabel={t('post.expand')}
      collapseLabel={t('post.collapse')}
      closeLabel={t('post.close')}
    >
      <div className="flex flex-col gap-4 pt-2">
        {isPublic ? null : (
          <p role="note" className="community-inset flex items-start gap-2.5 p-4 text-sm">
            <Icon name="lock" className="mt-0.5 size-4" />
            {t('share.notPublic')}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <Button
            variant="secondary"
            icon={<Icon name={copy.state === 'copied' ? 'check' : 'link'} />}
            onClick={() => void copy.copy()}
          >
            {t('post.copyLink')}
          </Button>
          {isPublic && nativeShare ? (
            <Button variant="secondary" icon={<Icon name="share" />} onClick={() => void shareOnDevice()}>
              {t('share.device')}
            </Button>
          ) : null}
          <p
            role="status"
            className={
              copy.state === 'idle' && !deviceFailed ? 'sr-only' : 'text-sm text-text-muted'
            }
          >
            {deviceFailed || copy.state === 'failed'
              ? t('post.shareFailed')
              : copy.state === 'copied'
                ? t('post.linkCopied')
                : ''}
          </p>
        </div>

        {isPublic ? (
          <>
            <Input
              label={t('share.publicLink')}
              readOnly
              value={typeof window === 'undefined' ? '' : postUrl(post.id, locale)}
              onFocus={(event) => event.currentTarget.select()}
            />
            <section aria-labelledby={`share-chat-${post.id}`} className="flex flex-col gap-2">
              <h3 id={`share-chat-${post.id}`} className="font-semibold">
                {t('share.toMessages')}
              </h3>
              {open ? <SendToChat post={post} userId={userId} /> : null}
            </section>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
