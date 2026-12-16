'use client';

import { Button, Callout, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Fragment, useEffect, useRef } from 'react';

import { setBlocked } from '@/features/community/safety/client';
import { Link, useRouter } from '@/i18n/navigation';

import {
  type Conversation,
  conversationKey,
  conversationsKey,
  getConversation,
  leaveConversation,
  listMessages,
  markRead,
  messagesKey,
  unreadKey,
} from './api';
import { ChatAvatar } from './ChatAvatar';
import { Composer } from './Composer';
import { MessageItem } from './Message';
import { POLL_MS } from './useChatStream';

export function conversationName(c: Conversation, fallback: string): string {
  if (c.kind === 'club') return c.club?.name || fallback;
  if (c.kind === 'group') return c.title || fallback;
  return c.members[0]?.display_name || fallback;
}

function Header({ conversation }: { conversation: Conversation }) {
  const t = useTranslations('community-messages');
  const client = useQueryClient();
  const router = useRouter();
  const other = conversation.kind === 'direct' ? conversation.members[0] : undefined;
  const leave = useMutation({
    mutationFn: () => leaveConversation(conversation.id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: conversationsKey });
      router.push('/community/messages');
    },
  });
  const block = useMutation({
    mutationFn: () => setBlocked(other?.id ?? '', true),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: conversationsKey });
      router.push('/community/messages');
    },
  });
  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-border bg-surface p-3">
      <Button asChild variant="ghost" className="md:hidden">
        <Link href="/community/messages">{t('back')}</Link>
      </Button>
      {other ? <ChatAvatar author={other} size={40} /> : null}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-xl font-semibold">{conversationName(conversation, t('unknown'))}</h2>
        {conversation.kind !== 'direct' ? (
          <p className="text-sm text-text-muted">{t('members', { count: conversation.member_count })}</p>
        ) : null}
      </div>
      {conversation.kind === 'group' ? (
        <Button type="button" variant="ghost" disabled={leave.isPending} onClick={() => leave.mutate()}>
          {t('leave')}
        </Button>
      ) : null}
      {other ? (
        <Button type="button" variant="ghost" disabled={block.isPending} onClick={() => block.mutate()}>
          {t('block')}
        </Button>
      ) : null}
      {leave.isError || block.isError ? (
        <p role="alert" className="w-full font-semibold text-critical-text">
          {t('actionFailed')}
        </p>
      ) : null}
    </header>
  );
}

/** One chat: the messages (newest at the bottom), the box to write, real-time refresh. */
export function ChatView({ id, live }: { id: string; live: boolean }) {
  const t = useTranslations('community-messages');
  const client = useQueryClient();
  const format = useFormatter();
  const bottom = useRef<HTMLDivElement>(null);
  const refetchInterval = live ? false : POLL_MS;

  const conversation = useQuery({
    queryKey: conversationKey(id),
    queryFn: ({ signal }) => getConversation(id, signal),
    refetchInterval,
    retry: 1,
  });
  const messages = useInfiniteQuery({
    queryKey: messagesKey(id),
    queryFn: ({ pageParam, signal }) => listMessages(id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    refetchInterval,
  });

  // Oldest first for reading.
  const items = (messages.data?.pages ?? []).flatMap((page) => page.items).reverse();
  const newest = items.at(-1)?.id;

  useEffect(() => {
    if (!newest) return;
    const calm =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    bottom.current?.scrollIntoView?.({ block: 'end', behavior: calm ? 'auto' : 'smooth' });
    void markRead(id)
      .then(() => {
        void client.invalidateQueries({ queryKey: unreadKey });
        return client.invalidateQueries({ queryKey: conversationsKey });
      })
      .catch(() => undefined);
  }, [newest, id, client]);

  if (conversation.isPending) return <Skeleton className="m-4 h-48" label={t('loading')} />;
  if (conversation.isError) return <Callout variant="critical" title={t('notFound')} className="m-4" />;

  return (
    <section aria-label={conversationName(conversation.data, t('unknown'))} className="flex h-full min-h-[60vh] flex-col">
      <Header conversation={conversation.data} />
      <div className="flex-1 overflow-y-auto bg-surface p-3 md:p-4">
        {messages.hasNextPage ? (
          <Button
            type="button"
            variant="ghost"
            disabled={messages.isFetchingNextPage}
            onClick={() => void messages.fetchNextPage()}
          >
            {t('older')}
          </Button>
        ) : null}
        {messages.isError ? <Callout variant="critical" title={t('loadError')} /> : null}
        {messages.isPending ? <Skeleton className="h-24" label={t('loading')} /> : null}
        {messages.isSuccess && items.length === 0 ? (
          <p className="community-rise mx-auto my-8 max-w-xs rounded-card bg-surface-muted p-4 text-center text-text-muted">
            {t('empty')}
          </p>
        ) : null}
        <ol aria-live="polite" className="flex flex-col gap-3">
          {items.map((message, index) => {
            const previous = items[index - 1];
            const day = new Date(message.created_at).toDateString();
            const newDay = !previous || new Date(previous.created_at).toDateString() !== day;
            const startsGroup = newDay || previous?.author.id !== message.author.id;
            return (
              <Fragment key={message.id}>
                {newDay ? (
                  <li role="separator" className="flex justify-center py-1">
                    <span className="rounded-full bg-surface-muted px-3 py-0.5 text-xs font-semibold text-text-muted">
                      {format.dateTime(new Date(message.created_at), { dateStyle: 'medium' })}
                    </span>
                  </li>
                ) : null}
                <MessageItem
                  message={message}
                  showAuthor={conversation.data.kind !== 'direct'}
                  startsGroup={startsGroup}
                />
              </Fragment>
            );
          })}
        </ol>
        <div ref={bottom} />
      </div>
      {conversation.data.can_write ? (
        <Composer conversationId={id} />
      ) : (
        <p className="border-t border-border p-3 text-text-muted">{t('cannotWrite')}</p>
      )}
    </section>
  );
}
