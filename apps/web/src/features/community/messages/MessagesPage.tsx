'use client';

import { Button, Callout, Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { type CSSProperties, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { type Conversation, conversationsKey, listConversations, openConversation } from './api';
import { ChatAvatar } from './ChatAvatar';
import { ChatView, conversationName } from './ChatView';
import { NewChatDialog } from './NewChatDialog';
import { POLL_MS, useChatStream } from './useChatStream';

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
        className={`mt-ease flex min-h-16 items-center gap-3 border-b border-border p-3 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
          active ? 'bg-surface-muted shadow-[inset_3px_0_0_var(--color-brand)]' : ''
        }`}
      >
        <ChatAvatar author={other ?? { display_name: name, avatar: null }} size={44} />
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
              <span className="shrink-0 rounded-full bg-accent px-2 text-xs font-semibold text-on-accent">
                {t('unread')}
              </span>
            ) : null}
          </span>
        </span>
      </Link>
    </li>
  );
}

function PlusMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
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
    <div className="flex flex-col gap-2 border-b border-border p-3">
      <p>{t('fromProfile')}</p>
      <Button type="button" disabled={open.isPending} onClick={() => open.mutate()}>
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

/**
 * `/community/messages` and `/community/messages/<id>`: the list of chats and the open chat side
 * by side on wide screens, one at a time on narrow ones. `?to=<user id>` offers to start a direct
 * chat with that person (for a "Message" button on a profile).
 */
export function MessagesPage({ conversationId }: { conversationId?: string }) {
  const t = useTranslations('community-messages');
  const { live } = useChatStream();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const to = useSearchParams().get('to');
  const client = useQueryClient();
  const list = useQuery({
    queryKey: conversationsKey,
    queryFn: ({ signal }) => listConversations(signal),
    refetchInterval: live ? false : POLL_MS,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });

  const needle = search.trim().toLowerCase();
  const shown = (list.data?.items ?? []).filter(
    (conversation) =>
      needle === '' || conversationName(conversation, '').toLowerCase().includes(needle),
  );

  if (list.isError && list.error instanceof ApiError && list.error.status === 401) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Callout variant="info" title={t('loginRequired')}>
          <Link
            href={`/login?next=${encodeURIComponent('/community/messages')}`}
            className="underline"
          >
            {t('login')}
          </Link>
        </Callout>
      </div>
    );
  }

  // With no conversations at all there is nothing to list or pick: one empty state for the whole card.
  const empty = !conversationId && !to && list.data?.items.length === 0;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-3xl font-bold">{t('title')}</h1>
        <Button type="button" size="lg" icon={<PlusMark />} onClick={() => setCreating(true)}>
          {t('new.action')}
        </Button>
      </div>
      {live ? null : <p className="text-sm text-text-muted">{t('polling')}</p>}
      {empty ? (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 rounded-card border border-border bg-surface p-8 text-center shadow-card">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG, like EmptyState */}
          <img
            src="/illustrations/groups.svg"
            alt=""
            aria-hidden="true"
            loading="lazy"
            width={240}
            height={150}
            className="h-auto w-full max-w-56"
          />
          <h2 className="text-xl font-bold">{t('emptyList.title')}</h2>
          <p className="max-w-md text-text-muted">{t('emptyList.text')}</p>
          <Button type="button" icon={<PlusMark />} onClick={() => setCreating(true)}>
            {t('new.action')}
          </Button>
        </div>
      ) : (
        <div className="grid min-h-[70vh] overflow-hidden rounded-card border border-border bg-surface shadow-card md:grid-cols-[21rem_1fr]">
          <nav
            aria-label={t('listLabel')}
            className={
              conversationId
                ? 'hidden md:block md:border-r md:border-border'
                : 'md:border-r md:border-border'
            }
          >
            {to ? <StartFromProfile userId={to} /> : null}
            {list.data && list.data.items.length > 0 ? (
              <div className="border-b border-border p-3">
                <Input
                  type="search"
                  variant="search"
                  label={t('search.label')}
                  placeholder={t('search.label')}
                  value={search}
                  maxLength={80}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            ) : null}
            {list.isPending ? <Skeleton className="m-3 h-24" label={t('loading')} /> : null}
            {list.isError ? (
              <div className="p-3">
                <Callout variant="critical" title={t('loadError')} />
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-2"
                  onClick={() => void client.invalidateQueries({ queryKey: conversationsKey })}
                >
                  {t('retry')}
                </Button>
              </div>
            ) : null}
            <ul>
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
          <div className={conversationId ? '' : 'hidden md:block'}>
            {conversationId ? (
              <ChatView id={conversationId} live={live} />
            ) : (
              <div className="flex h-full min-h-[40vh] flex-col items-center justify-center gap-3 p-6 text-center">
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
      <p className="text-sm text-text-muted">{t('whoCanWrite')}</p>
      <NewChatDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
