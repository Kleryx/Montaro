'use client';

import { Button, Dialog, Input, SegmentedControl } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { RulesGate } from '@/features/community/safety/RulesGate';
import { useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  conversationsKey,
  listFollowing,
  listMyClubs,
  MAX_GROUP_MEMBERS,
  type NewConversation,
  openConversation,
} from './api';

type Mode = 'direct' | 'group' | 'club';

/** Starts a direct chat (with somebody you follow, who follows you back or shares a club), a chat
 * of friends, or the chat of one of your clubs. The API checks who may write to whom. */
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
    enabled: open && mode !== 'club',
  });
  const clubs = useQuery({
    queryKey: ['community', 'clubs-pick'],
    queryFn: ({ signal }) => listMyClubs(signal),
    enabled: open && mode === 'club',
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

  const error =
    create.error instanceof ApiError && create.error.code === 'message_not_allowed'
      ? t('new.notAllowed')
      : create.isError
        ? t('new.failed')
        : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t('new.title')} description={t('new.description')} closeLabel={t('close')}>
      <RulesGate>
        {(request) => (
          <div className="flex flex-col gap-4">
            <SegmentedControl
              label={t('new.kind')}
              value={mode}
              onValueChange={(value) => {
                setMode(value as Mode);
                setPeople([]);
              }}
              options={[
                { value: 'direct', label: t('new.direct') },
                { value: 'group', label: t('new.group') },
                { value: 'club', label: t('new.club') },
              ]}
            />
            {mode === 'group' ? (
              <Input label={t('new.groupTitle')} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
            ) : null}
            {mode !== 'club' ? (
              <fieldset className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                <legend className="mb-1 font-semibold">{t(mode === 'direct' ? 'new.pickPerson' : 'new.pickPeople')}</legend>
                {following.isError ? <p role="alert" className="font-semibold text-critical-text">{t('new.failed')}</p> : null}
                {following.data && following.data.items.length === 0 ? (
                  <p className="text-text-muted">{t('new.noFollowing')}</p>
                ) : null}
                {following.data?.items.map(({ user }) => (
                  <label key={user.id} className="flex min-h-11 items-center gap-2">
                    <input
                      type={mode === 'direct' ? 'radio' : 'checkbox'}
                      name="person"
                      checked={people.includes(user.id)}
                      onChange={() => toggle(user.id)}
                    />
                    {user.display_name}
                  </label>
                ))}
              </fieldset>
            ) : (
              <fieldset className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                <legend className="mb-1 font-semibold">{t('new.pickClub')}</legend>
                {clubs.isError ? <p role="alert" className="font-semibold text-critical-text">{t('new.failed')}</p> : null}
                {clubs.data && clubs.data.items.length === 0 ? <p className="text-text-muted">{t('new.noClubs')}</p> : null}
                {clubs.data?.items.map((club) => (
                  <Button
                    key={club.id}
                    type="button"
                    variant="secondary"
                    disabled={create.isPending}
                    onClick={() => request(() => create.mutate({ kind: 'club', club_id: club.id }))}
                  >
                    {club.name}
                  </Button>
                ))}
              </fieldset>
            )}
            {error ? <p role="alert" className="font-semibold text-critical-text">{error}</p> : null}
            {mode !== 'club' ? (
              <Button
                type="button"
                disabled={
                  create.isPending || people.length === 0 || (mode === 'group' && title.trim() === '')
                }
                onClick={() =>
                  request(() =>
                    create.mutate(
                      mode === 'direct'
                        ? { kind: 'direct', user_id: people[0] ?? '' }
                        : { kind: 'group', member_ids: people, title: title.trim() },
                    ),
                  )
                }
              >
                {t('new.start')}
              </Button>
            ) : null}
          </div>
        )}
      </RulesGate>
    </Dialog>
  );
}
