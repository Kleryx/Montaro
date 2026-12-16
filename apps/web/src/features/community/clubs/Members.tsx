'use client';

import { Button, Skeleton } from '@montaro/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import { Avatar } from '../shared';
import { type Club, type ClubRole, clubKey, fetchMembers, type Member, membersKey, removeMember, setRole } from './api';
import { ClubError, MoreButton } from './shared';

function MemberRow({ club, member, userId }: { club: Club; member: Member; userId: string }) {
  const t = useTranslations('community-clubs');
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: membersKey(club.id) });
    void client.invalidateQueries({ queryKey: clubKey(club.id) });
  };
  const role = useMutation({
    mutationFn: (next: ClubRole) => setRole(club.id, member.user.id, next),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (ban: boolean) => removeMember(club.id, member.user.id, ban),
    onSuccess: refresh,
  });
  const me = club.my_role;
  const self = member.user.id === userId;
  const canRemove =
    !self && member.role !== 'admin' && (me === 'admin' || (me === 'moderator' && member.role === 'member'));
  return (
    <li className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
      <div className="flex items-center gap-3">
        <Avatar author={member.user} size={36} />
        <span className="min-w-0 flex-1 truncate font-semibold">
          {member.user.display_name || t('unknown')}
        </span>
        <span className="text-sm text-text-muted">{t(`roles.${member.role}`)}</span>
      </div>
      {!self && (me === 'admin' || canRemove) ? (
        <div className="flex flex-wrap gap-2">
          {me === 'admin' && member.role === 'member' ? (
            <Button variant="secondary" disabled={role.isPending} onClick={() => role.mutate('moderator')}>
              {t('members.makeModerator')}
            </Button>
          ) : null}
          {me === 'admin' && member.role === 'moderator' ? (
            <>
              <Button variant="secondary" disabled={role.isPending} onClick={() => role.mutate('member')}>
                {t('members.makeMember')}
              </Button>
              <Button variant="secondary" disabled={role.isPending} onClick={() => role.mutate('admin')}>
                {t('members.handOver')}
              </Button>
            </>
          ) : null}
          {canRemove ? (
            <>
              <Button variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(false)}>
                {t('members.remove')}
              </Button>
              <Button variant="ghost" disabled={remove.isPending} onClick={() => remove.mutate(true)}>
                {t('members.ban')}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
      {role.isError ? <ClubError error={role.error} title={t('members.failed')} /> : null}
      {remove.isError ? <ClubError error={remove.error} title={t('members.failed')} /> : null}
    </li>
  );
}

/** The people of a club and their roles. Only members see this list. */
export function Members({ club, userId }: { club: Club; userId: string }) {
  const t = useTranslations('community-clubs');
  const query = useInfiniteQuery({
    queryKey: membersKey(club.id),
    queryFn: ({ pageParam, signal }) => fetchMembers(club.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
  if (query.isPending) return <Skeleton className="h-32" label={t('loading')} />;
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2">
        <ClubError error={query.error} title={t('members.loadFailed')} />
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  const items = query.data.pages.flatMap((page) => page.items);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-muted">
        {t('members.hint')}{' '}
        <Link href="/community/messages" className="font-semibold text-brand underline">
          {t('members.chat')}
        </Link>
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((member) => (
          <MemberRow key={member.user.id} club={club} member={member} userId={userId} />
        ))}
      </ul>
      <MoreButton
        hasNext={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onMore={() => void query.fetchNextPage()}
      />
    </div>
  );
}
