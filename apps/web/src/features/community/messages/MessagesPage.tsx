'use client';

import { Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { type CSSProperties, useState, useSyncExternalStore } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { type Conversation, conversationsKey, listConversations, openConversation } from './api';
import { ChatAvatar } from './ChatAvatar';
import { ChatView, conversationName } from './ChatView';
import { NewChatDialog } from './NewChatDialog';
import { CommunityShell } from '../CommunityShell';
import { POLL_MS, useChatStream } from './useChatStream';
import {
  Button,
  Detail,
  EmptyState,
  Icon,
  LoadError,
  LoginCard,
  PageHeader,
  pageClass,
} from '../ui';

function Row({
  conversation,
  active,
  index,
}: {
  conversation: Conversation;
  active: boolean;
  index: number;
}) {
  const t = useTranslations('community-messages');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const last = conversation.last_message;
  const name = conversationName(conversation, t('unknown'));
  const other = conversation.kind === 'direct' ? conversation.members[0] : undefined;
  const preview = last
    ? last.text || (last.has_attachment ? t('attachmentPreview') : '')
    : t('noMessagesYet');
  return (
    <li
      className="community-rise"
      style={{ '--community-delay': `${Math.min(index, 8) * 30}ms` } as CSSProperties}
    >
      <Link
        href={`/community/messages/${conversation.id}`}
        aria-current={active ? 'page' : undefined}
        className={`mt-ease mx-2 flex min-h-[72px] items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-surface-muted/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
          active ? '!bg-surface-muted' : ''
        }`}
      >
        <ChatAvatar author={other ?? { display_name: name, avatar: null }} size={48} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span
              className={`min-w-0 flex-1 truncate ${conversation.unread ? 'font-bold' : 'font-semibold'}`}
            >
              {name}
            </span>
            {last ? (
              <time className="shrink-0 text-xs text-text-muted" dateTime={last.created_at}>
                {format.relativeTime(new Date(last.created_at), now)}
              </time>
            ) : null}
          </span>
          <span className="flex items-center gap-2">
            <span
              className={`min-w-0 flex-1 truncate text-sm ${
                conversation.unread ? 'font-semibold text-text' : 'text-text-muted'
              }`}
            >
              {preview}
            </span>
            {conversation.unread ? (
              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-on-accent">
                {t('unread')}
              </span>
            ) : null}
          </span>
        </span>
      </Link>
    </li>
  );
}

function StartFromProfile({ userId }: { userId: string }) {
  const t = useTranslations('community-messages');
  const router = useRouter();
  const open = useMutation({
    mutationFn: () => openConversation({ kind: 'direct', user_id: userId }),
    onSuccess: (conversation) => router.push(`/community/messages/${conversation.id}`),
  });
  const notAllowed = open.error instanceof ApiError && open.error.code === 'message_not_allowed';
  return (
    <div className="community-inset mx-3 mt-3 flex flex-col items-start gap-3 p-4">
      <p className="text-sm">{t('fromProfile')}</p>
      <Button
        type="button"
        size="sm"
        loading={open.isPending}
        onClick={() => open.mutate()}
        icon={<Icon name="chat" className="size-4" />}
      >
        {t('new.start')}
      </Button>
      {open.isError ? (
        <p role="alert" className="font-semibold text-critical-text">
          {notAllowed ? t('new.notAllowed') : t('new.failed')}
        </p>
      ) : null}
    </div>
  );
}

const never = () => () => {};
const inBrowser = () => true;
const onServer = () => false;

/**
 * `/community/messages` and `/community/messages/<id>`: the list of chats and the open chat side
 * by side on wide screens, one at a time on narrow ones. `?to=<user id>` offers to start a direct
 * chat with that person (for a "Message" button on a profile).
 */
export function MessagesPage({ conversationId }: { conversationId?: string }) {
  return (
    // On a phone an open chat takes the whole page, without the menu of the community.
    <CommunityShell menuClassName={conversationId ? 'max-md:hidden' : undefined}>
      <Messages {...(conversationId ? { conversationId } : {})} />
    </CommunityShell>
  );
}

function Messages({ conversationId }: { conversationId?: string }) {
  const t = useTranslations('community-messages');
  const { live } = useChatStream();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const to = useSearchParams().get('to');
  const client = useQueryClient();
  // The icon in the header asks for the same list and can have it before this page wakes up in the
  // browser. The first drawing must still match the one of the server, which has no list.
  const awake = useSyncExternalStore(never, inBrowser, onServer);
  const query = useQuery({
    queryKey: conversationsKey,
    queryFn: ({ signal }) => listConversations(signal),
    refetchInterval: live ? false : POLL_MS,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });

  const needle = search.trim().toLowerCase();
  const list = awake ? query : { data: undefined, error: null, isPending: true, isError: false };
  const shown = (list.data?.items ?? []).filter(
    (conversation) =>
      needle === '' || conversationName(conversation, '').toLowerCase().includes(needle),
  );

  if (list.isError && list.error instanceof ApiError && list.error.status === 401) {
    return (
      <LoginCard title={t('loginRequired')} action={t('login')} next="/community/messages" />
    );
  }

  // With no conversations at all there is nothing to list or pick: one empty state for the whole card.
  const empty = !conversationId && !to && list.data?.items.length === 0;

  return (
    <div className={`${pageClass} ${conversationId ? 'max-md:gap-0 max-md:py-3' : ''}`}>
      {/* On a phone an open chat takes the whole page; its header has the way back. */}
      <PageHeader
        className={conversationId ? 'max-md:hidden' : undefined}
        title={t('title')}
        action={
          <Button type="button" size="lg" icon={<Icon name="plus" />} onClick={() => setCreating(true)}>
            {t('new.action')}
          </Button>
        }
      />
      {live ? null : (
        <p className="px-1 text-sm text-text-muted">
          <Detail icon="refresh">{t('polling')}</Detail>
        </p>
      )}
      {empty ? (
        <EmptyState
          className="min-h-[50vh] justify-center"
          illustration="/illustrations/groups.svg"
          title={t('emptyList.title')}
          description={t('emptyList.text')}
          action={
            <Button type="button" icon={<Icon name="plus" />} onClick={() => setCreating(true)}>
              {t('new.action')}
            </Button>
          }
        />
      ) : (
        <div className="community-card grid h-[calc(100dvh-13.5rem)] min-h-[30rem] grid-rows-[minmax(0,1fr)] overflow-hidden md:grid-cols-[21rem_minmax(0,1fr)]">
          <nav
            aria-label={t('listLabel')}
            className={
              conversationId
                ? 'hidden min-h-0 overflow-y-auto md:block md:border-r md:border-border'
                : 'min-h-0 overflow-y-auto md:border-r md:border-border'
            }
          >
            {to ? <StartFromProfile userId={to} /> : null}
            {list.data && list.data.items.length > 0 ? (
              <div className="p-3 pb-2">
                <Input
                  type="search"
                  variant="search"
                  className="community-field h-11 !rounded-full !shadow-none ring-0 focus-within:ring-0"
                  label={t('search.label')}
                  placeholder={t('search.label')}
                  value={search}
                  maxLength={80}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            ) : null}
            {list.isPending ? (
              <div className="flex flex-col gap-4 p-4">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center gap-3">
                    <Skeleton
                      className="size-12 shrink-0 rounded-full"
                      label={row === 0 ? t('loading') : undefined}
                    />
                    <div className="flex flex-1 flex-col gap-2">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-3 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            {list.isError ? (
              <LoadError
                className="p-3"
                title={t('loadError')}
                retry={t('retry')}
                onRetry={() => void client.invalidateQueries({ queryKey: conversationsKey })}
              />
            ) : null}
            <ul className="flex flex-col gap-0.5 pb-2">
              {shown.map((conversation, index) => (
                <Row
                  key={conversation.id}
                  conversation={conversation}
                  active={conversation.id === conversationId}
                  index={index}
                />
              ))}
            </ul>
            {list.data && list.data.items.length > 0 && shown.length === 0 ? (
              <p className="p-4 text-sm text-text-muted">{t('search.none')}</p>
            ) : null}
          </nav>
          <div className={conversationId ? 'min-h-0 min-w-0' : 'hidden min-h-0 md:block'}>
            {conversationId ? (
              <ChatView id={conversationId} live={live} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG, like EmptyState */}
                <img
                  src="/illustrations/groups.svg"
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  width={240}
                  height={150}
                  className="h-auto w-full max-w-48"
                />
                <p className="text-text-muted">{t('pickOne')}</p>
              </div>
            )}
          </div>
        </div>
      )}
      <p className={`px-1 text-sm text-text-muted ${conversationId ? 'max-md:hidden' : ''}`}>
        <Detail icon="lock">{t('whoCanWrite')}</Detail>
      </p>
      <NewChatDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
