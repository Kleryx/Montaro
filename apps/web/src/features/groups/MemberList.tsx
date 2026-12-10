'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { PlanBadge } from '@/features/billing/SupporterBadge';

import { groupKey, groupsKey, removeMember, sendRsvp } from './client';
import { type Group, type Member, RSVPS, type Rsvp } from './schemas';

export function MemberList({
  group,
  me,
  onLeft,
}: {
  group: Group;
  me: string;
  onLeft: () => void;
}) {
  const t = useTranslations('groups');
  const queryClient = useQueryClient();
  const mine = group.members.find((member) => member.user_id === me);
  const isOrganizer = mine?.role === 'organizer';

  const rsvp = useMutation({
    mutationFn: (status: Rsvp) => sendRsvp(group.id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: groupKey(group.id) }),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => removeMember(group.id, userId),
    onSuccess: async (_data, userId) => {
      await queryClient.invalidateQueries({ queryKey: groupsKey });
      if (userId === me) onLeft();
    },
  });

  return (
    <section aria-labelledby="group-members" className="flex flex-col gap-3">
      <h2 id="group-members" className="text-xl font-semibold">
        {t('members.title', { count: group.members.length })}
      </h2>
      {rsvp.isError ? <Callout variant="critical" title={t('errors.rsvpFailed')} /> : null}
      {remove.isError ? <Callout variant="critical" title={t('errors.removeFailed')} /> : null}

      {mine ? (
        <div role="group" aria-label={t('rsvp.label')} className="flex flex-wrap gap-2">
          {RSVPS.map((status) => (
            <Button
              key={status}
              variant={mine.rsvp === status ? 'primary' : 'secondary'}
              aria-pressed={mine.rsvp === status}
              disabled={rsvp.isPending}
              onClick={() => rsvp.mutate(status)}
            >
              {t(`rsvp.${status}`)}
            </Button>
          ))}
        </div>
      ) : null}

      <ul className="flex flex-col gap-2">
        {group.members.map((member) => (
          <li
            key={member.user_id}
            data-testid={`member-${member.user_id}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-strong bg-surface p-3"
          >
            <span>
              <span className="font-medium">{member.display_name}</span>
              {member.badge ? (
                <span className="ml-2">
                  <PlanBadge badge={member.badge} />
                </span>
              ) : null}
              {member.user_id === me ? ` (${t('members.you')})` : ''}
              <span className="ml-2 text-sm text-text-muted">{t(`role.${member.role}`)}</span>
            </span>
            <span className="flex items-center gap-2">
              <span>{member.rsvp ? t(`rsvp.status.${member.rsvp}`) : t('rsvp.status.none')}</span>
              <RemoveButton
                member={member}
                me={me}
                isOrganizer={isOrganizer}
                pending={remove.isPending}
                onRemove={() => remove.mutate(member.user_id)}
              />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RemoveButton({
  member,
  me,
  isOrganizer,
  pending,
  onRemove,
}: {
  member: Member;
  me: string;
  isOrganizer: boolean;
  pending: boolean;
  onRemove: () => void;
}) {
  const t = useTranslations('groups');
  const itself = member.user_id === me;
  // The organizer cannot leave: the group would have no organizer (they delete the group).
  if (member.role === 'organizer') return null;
  if (!itself && !isOrganizer) return null;
  return (
    <Button variant="ghost" disabled={pending} onClick={onRemove}>
      {itself ? t('members.leave') : t('members.remove', { name: member.display_name })}
    </Button>
  );
}
