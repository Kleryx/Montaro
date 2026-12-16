'use client';

import { Dialog, Input } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { listFriends } from '@/features/community/friends/api';
import { useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  conversationsKey,
  listFollowing,
  MAX_GROUP_MEMBERS,
  type NewConversation,
  openConversation,
} from './api';
import { ChatAvatar } from './ChatAvatar';
import { Button, Choices, Icon } from '../ui';

type Mode = 'direct' | 'group';

/** Starts a direct chat (with somebody you follow and who follows you back) or a chat of friends.
 * The API checks who may write to whom. */
export function NewChatDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('community-messages');
  const client = useQueryClient();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('direct');
  const [people, setPeople] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const following = useQuery({
    queryKey: ['community', 'following-pick'],
    queryFn: ({ signal }) => listFollowing(signal),
    enabled: open,
  });
  const friends = useQuery({
    queryKey: ['community', 'friends-pick'],
    queryFn: ({ signal }) => listFriends('', signal),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: (body: NewConversation) => openConversation(body),
    onSuccess: (conversation) => {
      void client.invalidateQueries({ queryKey: conversationsKey });
      onOpenChange(false);
      router.push(`/community/messages/${conversation.id}`);
    },
  });

  const toggle = (id: string) =>
    setPeople((current) =>
      mode === 'direct'
        ? [id]
        : current.includes(id)
          ? current.filter((x) => x !== id)
          : current.length < MAX_GROUP_MEMBERS - 1
            ? [...current, id]
            : current,
    );

  // Friends first, then the people followed who are not friends; each person once.
  const friendIds = new Set((friends.data?.items ?? []).map((item) => item.user.id));
  const pool = [
    ...(friends.data?.items ?? []).map((item) => ({ user: item.user, friend: true })),
    ...(following.data?.items ?? [])
      .filter((item) => !friendIds.has(item.user.id))
      .map((item) => ({ user: item.user, friend: false })),
  ];

  const error =
    create.error instanceof ApiError && create.error.code === 'message_not_allowed'
      ? t('new.notAllowed')
      : create.isError
        ? t('new.failed')
        : null;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('new.title')}
      description={t('new.description')}
      closeLabel={t('close')}
    >
      <div className="flex flex-col gap-4">
        <Choices<Mode>
          label={t('new.kind')}
          value={mode}
          onValueChange={(value) => {
            setMode(value);
            setPeople([]);
          }}
          options={[
            { value: 'direct', label: t('new.direct'), icon: 'user', tone: 'chat' },
            { value: 'group', label: t('new.group'), icon: 'people', tone: 'people' },
          ]}
        />
        {mode === 'group' ? (
          <Input
            label={t('new.groupTitle')}
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
          />
        ) : null}
        <fieldset className="flex max-h-64 min-w-0 flex-col gap-1 overflow-y-auto">
          <legend className="mb-1 font-semibold">
            {t(mode === 'direct' ? 'new.pickPerson' : 'new.pickPeople')}
          </legend>
          {following.isError ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t('new.failed')}
            </p>
          ) : null}
          {friends.isError ? (
            <p role="alert" className="font-semibold text-critical-text">
              {t('new.friendsFailed')}
            </p>
          ) : null}
          {following.data && friends.data && pool.length === 0 ? (
            <p className="text-text-muted">{t('new.noFollowing')}</p>
          ) : null}
          {pool.map(({ user, friend }) => (
            <label
              key={user.id}
              className="mt-ease flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-3 hover:bg-surface-muted/70 has-[:checked]:bg-accent/20"
            >
              <input
                type={mode === 'direct' ? 'radio' : 'checkbox'}
                name="person"
                checked={people.includes(user.id)}
                onChange={() => toggle(user.id)}
              />
              <ChatAvatar author={user} size={40} />
              <span className="min-w-0 flex-1 truncate font-semibold">{user.display_name}</span>
              {friend ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-text-muted">
                  <Icon name="check" className="size-3" />
                  {t('new.friendTag')}
                </span>
              ) : null}
            </label>
          ))}
        </fieldset>
        {error ? (
          <p role="alert" className="font-semibold text-critical-text">
            {error}
          </p>
        ) : null}
        <Button
          icon={<Icon name="chat" className="size-5" />}
          type="button"
          size="lg"
          loading={create.isPending}
          disabled={
            people.length === 0 || (mode === 'group' && title.trim() === '')
          }
          onClick={() =>
            create.mutate(
              mode === 'direct'
                ? { kind: 'direct', user_id: people[0] ?? '' }
                : { kind: 'group', member_ids: people, title: title.trim() },
            )
          }
        >
          {t('new.start')}
        </Button>
      </div>
    </Dialog>
  );
}
