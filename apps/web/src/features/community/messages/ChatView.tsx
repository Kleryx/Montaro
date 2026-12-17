'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  MoreIcon,
  Skeleton,
} from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Fragment, useEffect, useRef, useState } from 'react';

import { setBlocked } from '@/features/community/safety/client';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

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
import { Button, ConfirmDialog, Detail, Icon, LoadError, RoundButton } from '../ui';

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
  const name = conversationName(conversation, t('unknown'));
  const [confirming, setConfirming] = useState<'leave' | 'block' | null>(null);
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
    <header className="flex items-center gap-2 border-b border-border px-2 py-2.5 sm:gap-3 md:pl-4">
      <Button
        asChild
        variant="ghost"
        className="size-11 shrink-0 px-0 md:hidden"
        icon={<Icon name="back" />}
      >
        <Link href="/community/messages">
          <span className="sr-only">{t('back')}</span>
        </Link>
      </Button>
      <ChatAvatar author={other ?? { display_name: name, avatar: null }} size={42} />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-lg font-bold">{name}</h2>
        {conversation.kind !== 'direct' ? (
          <p className="text-sm text-text-muted">
            <Detail icon="people">{t('members', { count: conversation.member_count })}</Detail>
          </p>
        ) : null}
      </div>
      {conversation.kind === 'group' ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={<Icon name="exit" className="size-4" />}
          onClick={() => {
            leave.reset();
            setConfirming('leave');
          }}
        >
          <span className="max-sm:sr-only">{t('leave')}</span>
        </Button>
      ) : null}
      {other ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <RoundButton type="button" label={t('menu')} icon={<MoreIcon />} />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              className="text-critical-text"
              onSelect={() => {
                block.reset();
                setConfirming('block');
              }}
            >
              <Icon name="block" className="size-4" />
              {t('block')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <ConfirmDialog
        open={confirming === 'leave'}
        onOpenChange={(open) => setConfirming(open ? 'leave' : null)}
        title={t('leaveConfirm.title')}
        text={t('leaveConfirm.text')}
        confirm={t('leave')}
        icon="exit"
        cancel={t('delete.no')}
        pending={leave.isPending}
        error={leave.isError ? t('actionFailed') : null}
        onConfirm={() => leave.mutate()}
      />
      <ConfirmDialog
        open={confirming === 'block'}
        onOpenChange={(open) => setConfirming(open ? 'block' : null)}
        title={t('blockConfirm.title', { name })}
        text={t('blockConfirm.text')}
        confirm={t('block')}
        icon="block"
        cancel={t('delete.no')}
        pending={block.isPending}
        error={block.isError ? t('actionFailed') : null}
        onConfirm={() => block.mutate()}
      />
    </header>
  );
}

/** One chat: the messages (newest at the bottom), the box to write, real-time refresh. */
export function ChatView({ id, live }: { id: string; live: boolean }) {
  const t = useTranslations('community-messages');
  const client = useQueryClient();
  const format = useFormatter();
  const scroller = useRef<HTMLDivElement>(null);
  const opened = useRef<string | null>(null);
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
  // The messages can arrive before the chat itself; there is nothing to scroll until both are here.
  const ready = conversation.isSuccess;

  useEffect(() => {
    if (!newest || !ready) return;
    const calm =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Only the messages move, never the page. A chat that was just opened starts at its end.
    const box = scroller.current;
    box?.scrollTo?.({
      top: box.scrollHeight,
      behavior: calm || opened.current !== id ? 'auto' : 'smooth',
    });
    opened.current = id;
    void markRead(id)
      .then(() => {
        void client.invalidateQueries({ queryKey: unreadKey });
        return client.invalidateQueries({ queryKey: conversationsKey });
      })
      .catch(() => undefined);
  }, [newest, ready, id, client]);

  if (conversation.isPending) return <Skeleton className="m-4 h-48 rounded-2xl" label={t('loading')} />;
  if (conversation.isError) {
    const gone =
      conversation.error instanceof ApiError && [403, 404].includes(conversation.error.status);
    return (
      <LoadError
        className="p-4"
        title={gone ? t('notFound') : t('loadError')}
        retry={t('retry')}
        onRetry={gone ? undefined : () => void conversation.refetch()}
      />
    );
  }

  return (
    <section aria-label={conversationName(conversation.data, t('unknown'))} className="flex h-full min-h-0 flex-col">
      <Header conversation={conversation.data} />
      <div
        ref={scroller}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-3 md:p-5"
      >
        {messages.hasNextPage ? (
          <Button
            icon={<Icon name="up" className="size-4" />}
            type="button"
            variant="secondary"
            size="sm"
            className="mx-auto mb-3 flex"
            loading={messages.isFetchingNextPage}
            onClick={() => void messages.fetchNextPage()}
          >
            {t('older')}
          </Button>
        ) : null}
        {messages.isError ? (
          <LoadError
            title={t('loadError')}
            retry={t('retry')}
            onRetry={() => void messages.refetch()}
          />
        ) : null}
        {messages.isPending ? <Skeleton className="h-24" label={t('loading')} /> : null}
        {messages.isSuccess && items.length === 0 ? (
          <p className="community-rise mx-auto my-8 community-inset max-w-xs p-5 text-center text-text-muted">
            {t(conversation.data.can_write ? 'empty' : 'noMessagesYet')}
          </p>
        ) : null}
        <ol aria-live="polite" className="flex flex-col gap-1">
          {items.map((message, index) => {
            const previous = items[index - 1];
            const day = new Date(message.created_at).toDateString();
            const newDay = !previous || new Date(previous.created_at).toDateString() !== day;
            const startsGroup = newDay || previous?.author.id !== message.author.id;
            return (
              <Fragment key={message.id}>
                {newDay ? (
                  <li role="separator" className="flex justify-center py-3">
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
      </div>
      {conversation.data.can_write ? (
        <Composer conversationId={id} />
      ) : (
        <p className="border-t border-border p-4 text-sm text-text-muted">
          <Detail icon="lock">{t('cannotWrite')}</Detail>
        </p>
      )}
    </section>
  );
}
