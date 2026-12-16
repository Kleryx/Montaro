'use client';

import { Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { getPathname } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  type Conversation,
  conversationsKey,
  listConversations,
  MAX_MESSAGE,
  messagesKey,
  sendMessage,
} from '../messages/api';
import type { PickedPlace } from '../PlacePicker';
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

/**
 * Sends the item to a chat the person already has (a friend, a group or a club). A trail goes as
 * an attachment; a peak or a hut goes as a link in the text, because chat attachments only know
 * trails, plans and photos. Nothing is sent until the person taps a chat.
 */
export function ShareChat({ place, userId }: { place: PickedPlace; userId: string }) {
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
      if (place.kind === 'trail') {
        return sendMessage(conversation.id, {
          text: trimmed,
          attachment: { kind: 'trail', id: place.id },
          join: false,
        });
      }
      const path = getPathname({ href: `/places/${place.id}`, locale });
      const link = `${window.location.origin}${path}`;
      return sendMessage(conversation.id, {
        text: `${trimmed ? `${trimmed}\n` : ''}${place.name}: ${link}`,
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
      <p className="text-xs text-text-muted">{t('share.chatHint')}</p>
    </div>
  );
}
