'use client';

import { Button, Callout, EmptyState, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { RulesGate } from '@/features/community/safety/RulesGate';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { type Conversation, conversationsKey, listConversations, openConversation } from './api';
import { ChatView, conversationName } from './ChatView';
import { NewChatDialog } from './NewChatDialog';
import { POLL_MS, useChatStream } from './useChatStream';

function Row({ conversation, active }: { conversation: Conversation; active: boolean }) {
  const t = useTranslations('community-messages');
  const format = useFormatter();
  const last = conversation.last_message;
  const preview = last
    ? last.text || (last.has_attachment ? t('attachmentPreview') : '')
    : t('noMessagesYet');
  return (
    <li>
      <Link
        href={`/community/messages/${conversation.id}`}
        aria-current={active ? 'page' : undefined}
        className={`flex flex-col gap-0.5 border-b border-border p-3 hover:bg-surface-muted ${
          active ? 'bg-surface-muted' : ''
        }`}
      >
        <span className="flex items-center gap-2">
          <span className={`min-w-0 flex-1 truncate ${conversation.unread ? 'font-bold' : 'font-semibold'}`}>
            {conversationName(conversation, t('unknown'))}
          </span>
          {conversation.unread ? (
            <span className="rounded-full bg-accent px-2 text-xs text-on-accent">{t('unread')}</span>
          ) : null}
        </span>
        <span className="truncate text-sm text-text-muted">{preview}</span>
        {last ? (
          <time className="text-xs text-text-muted" dateTime={last.created_at}>
            {format.relativeTime(new Date(last.created_at))}
          </time>
        ) : null}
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
    <RulesGate>
      {(request) => (
        <div className="flex flex-col gap-2 border-b border-border p-3">
          <p>{t('fromProfile')}</p>
          <Button type="button" disabled={open.isPending} onClick={() => request(() => open.mutate())}>
            {t('new.start')}
          </Button>
          {open.isError ? (
            <p role="alert" className="font-semibold text-critical-text">
              {notAllowed ? t('new.notAllowed') : t('new.failed')}
            </p>
          ) : null}
        </div>
      )}
    </RulesGate>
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
  const to = useSearchParams().get('to');
  const client = useQueryClient();
  const list = useQuery({
    queryKey: conversationsKey,
    queryFn: ({ signal }) => listConversations(signal),
    refetchInterval: live ? false : POLL_MS,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });

  if (list.isError && list.error instanceof ApiError && list.error.status === 401) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Callout variant="info" title={t('loginRequired')}>
          <Link href={`/login?next=${encodeURIComponent('/community/messages')}`} className="underline">
            {t('login')}
          </Link>
        </Callout>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-3xl font-bold">{t('title')}</h1>
        <Button type="button" onClick={() => setCreating(true)}>
          {t('new.action')}
        </Button>
      </div>
      {live ? null : <p className="text-sm text-text-muted">{t('polling')}</p>}
      <div className="grid min-h-[70vh] overflow-hidden rounded-card border border-border bg-surface md:grid-cols-[20rem_1fr]">
        <nav aria-label={t('listLabel')} className={conversationId ? 'hidden md:block' : ''}>
          {to ? <StartFromProfile userId={to} /> : null}
          {list.isPending ? <Skeleton className="m-3 h-24" label={t('loading')} /> : null}
          {list.isError ? (
            <div className="p-3">
              <Callout variant="critical" title={t('loadError')} />
              <Button type="button" variant="secondary" className="mt-2" onClick={() => void client.invalidateQueries({ queryKey: conversationsKey })}>
                {t('retry')}
              </Button>
            </div>
          ) : null}
          {list.data && list.data.items.length === 0 ? (
            <EmptyState title={t('emptyList.title')} description={t('emptyList.text')} />
          ) : null}
          <ul>
            {list.data?.items.map((conversation) => (
              <Row key={conversation.id} conversation={conversation} active={conversation.id === conversationId} />
            ))}
          </ul>
        </nav>
        <div className={conversationId ? '' : 'hidden md:block'}>
          {conversationId ? (
            <ChatView id={conversationId} live={live} />
          ) : (
            <p className="p-6 text-text-muted">{t('pickOne')}</p>
          )}
        </div>
      </div>
      <p className="text-sm text-text-muted">{t('whoCanWrite')}</p>
      <NewChatDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
