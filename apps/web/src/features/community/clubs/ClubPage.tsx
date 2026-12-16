'use client';

import { Badge, Button, Callout, Dialog, Skeleton, Tabs } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';

import { CommunityGate } from '../CommunityPage';
import { MuteButton } from '../safety/SafetyActions';
import {
  type Club,
  clubKey,
  clubsKey,
  createInvite,
  deleteClub,
  fetchClub,
  joinClub,
  removeMember,
} from './api';
import { ClubEvents } from './ClubEvents';
import { ClubPosts } from './ClubPosts';
import { Forum } from './Forum';
import { Members } from './Members';
import { RulesAtEntry } from './RulesAtEntry';
import { ClubError, isStaff } from './shared';

function InviteButton({ club }: { club: Club }) {
  const t = useTranslations('community-clubs');
  const invite = useMutation({ mutationFn: () => createInvite(club.id) });
  return (
    <div className="flex flex-col gap-2">
      <Button variant="secondary" disabled={invite.isPending} onClick={() => invite.mutate()}>
        {t('invite.create')}
      </Button>
      {invite.data ? (
        <div role="status" className="flex flex-col gap-1 rounded-control bg-surface-muted p-3">
          <p className="text-sm text-text-muted">{t('invite.hint')}</p>
          <input
            readOnly
            aria-label={t('invite.link')}
            value={invite.data.invite_url}
            onFocus={(event) => event.target.select()}
            className="w-full rounded-control border border-border-strong bg-surface p-2 text-sm"
          />
        </div>
      ) : null}
      {invite.isError ? <ClubError error={invite.error} title={t('invite.failed')} /> : null}
    </div>
  );
}

function Header({ club, userId }: { club: Club; userId: string }) {
  const t = useTranslations('community-clubs');
  const router = useRouter();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const leave = useMutation({
    mutationFn: () => removeMember(club.id, userId, false),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: clubsKey });
      void client.invalidateQueries({ queryKey: clubKey(club.id) });
      if (club.club_type === 'private') router.push('/community/clubs');
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteClub(club.id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: clubsKey });
      router.push('/community/clubs');
    },
  });
  return (
    <header className="flex flex-col gap-3">
      <Link href="/community/clubs" className="text-sm font-semibold text-brand underline">
        {t('back')}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold">{club.name}</h1>
        <Badge tone={club.club_type === 'private' ? 'warning' : 'neutral'}>
          {t(`types.${club.club_type}`)}
        </Badge>
        {club.my_role ? <Badge tone="brand">{t(`roles.${club.my_role}`)}</Badge> : null}
      </div>
      <p className="text-sm text-text-muted">
        {[
          club.county ? (club.county.name ?? t('unknown')) : null,
          club.interest ? t(`interests.${club.interest}`) : null,
          t('memberCount', { count: club.member_count }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {club.description ? <p className="whitespace-pre-line">{club.description}</p> : null}
      {club.my_role ? (
        <div className="flex flex-wrap items-center gap-2">
          {isStaff(club.my_role) ? <InviteButton club={club} /> : null}
          <MuteButton scope="club" targetId={club.id} />
          {club.my_role === 'admin' ? (
            <Button variant="ghost" onClick={() => setConfirming(true)}>
              {t('delete.action')}
            </Button>
          ) : (
            <Button variant="ghost" disabled={leave.isPending} onClick={() => leave.mutate()}>
              {t('leave')}
            </Button>
          )}
        </div>
      ) : null}
      {leave.isError ? <ClubError error={leave.error} title={t('leaveFailed')} /> : null}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('delete.title')}
        description={t('delete.text')}
        closeLabel={t('close')}
      >
        <div className="flex flex-col gap-3">
          {remove.isError ? <ClubError error={remove.error} title={t('delete.failed')} /> : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              {t('cancel')}
            </Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {t('delete.confirm')}
            </Button>
          </div>
        </div>
      </Dialog>
    </header>
  );
}

function Body({ id, userId }: { id: string; userId: string }) {
  const t = useTranslations('community-clubs');
  const client = useQueryClient();
  const club = useQuery({ queryKey: clubKey(id), queryFn: ({ signal }) => fetchClub(id, signal) });
  const join = useMutation({
    mutationFn: (acceptRules: boolean) => joinClub(id, acceptRules),
    onSuccess: (next) => {
      client.setQueryData(clubKey(id), next);
      void client.invalidateQueries({ queryKey: clubsKey });
    },
  });

  if (club.isPending) return <Skeleton className="h-40" label={t('loading')} />;
  if (club.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={club.error} title={t('loadFailed')} />
        <Link href="/community/clubs" className="font-semibold text-brand underline">
          {t('back')}
        </Link>
      </div>
    );
  }
  const data = club.data;
  return (
    <div className="flex flex-col gap-5">
      <Header club={data} userId={userId} />
      {data.my_role === null ? (
        <>
          <Callout variant="info" title={t('membersOnly.title')}>
            {t('membersOnly.text')}
          </Callout>
          <RulesAtEntry
            club={data}
            pending={join.isPending}
            error={join.error}
            onJoin={(accept) => join.mutate(accept)}
          />
        </>
      ) : (
        <Tabs
          label={t('tabs.label')}
          items={[
            { value: 'forum', label: t('tabs.forum'), content: <Forum club={data} /> },
            { value: 'posts', label: t('tabs.posts'), content: <ClubPosts club={data} /> },
            { value: 'events', label: t('tabs.events'), content: <ClubEvents club={data} /> },
            { value: 'members', label: t('tabs.members'), content: <Members club={data} userId={userId} /> },
            ...(data.rules
              ? [
                  {
                    value: 'rules',
                    label: t('tabs.rules'),
                    content: <p className="whitespace-pre-line">{data.rules}</p>,
                  },
                ]
              : []),
          ]}
        />
      )}
    </div>
  );
}

/** `/community/clubs/<id>`: the club page. A person who is not in a public club sees what it is
 * about and its rules, and joins; a private club is not shown to people who are not in it. */
export function ClubPage({ id }: { id: string }) {
  return (
    <CommunityGate next={`/community/clubs/${id}`}>
      {(userId) => (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
          <Body id={id} userId={userId} />
        </div>
      )}
    </CommunityGate>
  );
}
