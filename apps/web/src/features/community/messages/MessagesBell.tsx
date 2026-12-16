'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { useHoverMenu } from '@/components/hoverMenu';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  type Conversation,
  conversationsKey,
  fetchUnreadCount,
  listConversations,
  unreadKey,
} from './api';
import { ChatAvatar } from './ChatAvatar';
import { conversationName } from './ChatView';
import { NewChatDialog } from './NewChatDialog';
import { UNREAD_POLL_MS, useUnreadStream } from './useUnreadStream';
import { Icon } from '../ui';

const MAX_BADGE = 99;
const MENU_SIZE = 6;

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

function ChatIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 10h8" />
    </svg>
  );
}

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      key={count}
      aria-hidden="true"
      className="community-pop absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-critical-strong px-1 text-[11px] font-bold leading-none text-on-critical-strong tabular-nums"
    >
      {count > MAX_BADGE ? `${MAX_BADGE}+` : count}
    </span>
  );
}

function Row({ conversation }: { conversation: Conversation }) {
  const t = useTranslations('community-messages');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const last = conversation.last_message;
  const name = conversationName(conversation, t('unknown'));
  const other = conversation.kind === 'direct' ? conversation.members[0] : undefined;
  return (
    <DropdownMenuItem asChild>
      <Link
        href={`/community/messages/${conversation.id}`}
        className={`flex w-full items-center gap-3 rounded-lg py-2 !h-auto ${conversation.unread ? 'bg-surface-muted/60' : ''}`}
      >
        <ChatAvatar author={other ?? { display_name: name, avatar: null }} size={40} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`truncate ${conversation.unread ? 'font-bold' : 'font-semibold'}`}>
            {name}
          </span>
          <span
            className={`truncate text-sm ${conversation.unread ? 'font-semibold' : 'text-text-muted'}`}
          >
            {last
              ? conversation.unread
                ? t('bell.newMessage')
                : t('bell.noNews')
              : t('noMessagesYet')}
            {last ? (
              <>
                {' · '}
                <time dateTime={last.created_at}>
                  {format.relativeTime(new Date(last.created_at), now)}
                </time>
              </>
            ) : null}
          </span>
        </span>
        {conversation.unread ? (
          <span
            aria-hidden="true"
            className="community-pop size-2.5 shrink-0 rounded-full bg-accent"
          />
        ) : null}
      </Link>
    </DropdownMenuItem>
  );
}

/**
 * The chat icon of the header (#1375): a badge with the unread messages (99+), updated in real
 * time, and a menu with the recent chats, "New message" and "See all". On a phone it goes straight
 * to the messages page. A visitor (401) gets no icon.
 */
export function MessagesBell() {
  const t = useTranslations('community-messages');
  const menu = useHoverMenu();
  const [stream, setStream] = useState(true);
  const [creating, setCreating] = useState(false);

  const unread = useQuery({
    queryKey: unreadKey,
    queryFn: ({ signal }) => fetchUnreadCount(signal),
    refetchInterval: stream ? false : UNREAD_POLL_MS,
    retry: (count, error) => !isUnauthorized(error) && count < 2,
  });
  const signedIn = unread.isSuccess || (unread.isError && !isUnauthorized(unread.error));
  const { live } = useUnreadStream(unread.isSuccess);
  useEffect(() => setStream(live), [live]);

  const latest = useQuery({
    queryKey: conversationsKey,
    queryFn: ({ signal }) => listConversations(signal),
    enabled: signedIn,
    refetchInterval: live ? false : UNREAD_POLL_MS,
  });

  if (!signedIn) return <span className="size-11" aria-hidden="true" />;

  const count = unread.data?.total ?? 0;
  const label =
    count > 0
      ? t('bell.openUnread', { count: count > MAX_BADGE ? MAX_BADGE : count })
      : t('bell.open');
  const items = (latest.data?.items ?? []).slice(0, MENU_SIZE);
  const circle =
    'flex size-8 items-center justify-center rounded-full bg-tint-strong group-hover:bg-tint group-focus-visible:ring-2 group-focus-visible:ring-current group-data-[state=open]:bg-tint';
  const button =
    'group relative flex size-11 items-center justify-center rounded-full outline-none focus:outline-none focus-visible:outline-none';

  return (
    <>
      <Link
        href="/community/messages"
        aria-label={label}
        title={t('title')}
        className={`${button} -mx-1.5 sm:hidden`}
      >
        <span className={circle}>
          <ChatIcon />
        </span>
        <Badge count={count} />
      </Link>
      <div className="hidden sm:block">
        <DropdownMenu {...menu.root}>
          <DropdownMenuTrigger
            aria-label={label}
            title={t('title')}
            className={button}
            {...menu.trigger}
          >
            <span className={circle}>
              <ChatIcon />
            </span>
            <Badge count={count} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            {...menu.content}
            align="end"
            className={`w-[min(24rem,calc(100vw-1rem))] ${menu.content.className ?? ''}`}
          >
            <div className="flex items-center gap-2 px-2.5 py-1.5">
              <p className="flex-1 text-sm font-bold">{t('title')}</p>
              <button
                type="button"
                onClick={() => {
                  menu.setOpen(false);
                  setCreating(true);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold underline-offset-2 hover:underline pointer-coarse:min-h-11"
              >
                <Icon name="plus" className="size-4" />
                {t('bell.newMessageAction')}
              </button>
            </div>
            <div className="max-h-[min(28rem,70vh)] overflow-y-auto">
              {latest.isPending ? (
                <p className="px-2.5 py-4 text-sm text-text-muted">{t('loading')}</p>
              ) : null}
              {latest.isError ? (
                <div className="flex flex-col items-start gap-1 px-2.5 py-3">
                  <p role="alert" className="text-sm font-semibold text-critical-text">
                    {t('loadError')}
                  </p>
                  <button
                    type="button"
                    onClick={() => void latest.refetch()}
                    className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold underline pointer-coarse:min-h-11"
                  >
                    <Icon name="refresh" className="size-4" />
                    {t('retry')}
                  </button>
                </div>
              ) : null}
              {latest.isSuccess && items.length === 0 ? (
                <p className="px-2.5 py-4 text-sm text-text-muted">{t('bell.empty')}</p>
              ) : null}
              {items.map((conversation) => (
                <Row key={conversation.id} conversation={conversation} />
              ))}
            </div>
            <DropdownMenuItem asChild>
              <Link
                href="/community/messages"
                className="mt-1 justify-center gap-2 border-t border-border font-semibold"
              >
                <Icon name="chat" className="size-[18px]" />
                {t('bell.seeAll')}
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <NewChatDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
