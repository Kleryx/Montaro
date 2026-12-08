'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { CheckpointEditor } from './CheckpointEditor';
import { deleteGroup, getGroup, groupKey, groupsKey } from './client';
import { GroupMap, type GroupMapData } from './GroupMap';
import { GroupsGate } from './GroupsGate';
import { InviteButton } from './InviteButton';
import { MemberList } from './MemberList';
import { NoTrackingNotice } from './NoTrackingNotice';
import { RollCallForm, RollCallHistory } from './RollCalls';
import { type Group, type RollCall, summaryName } from './schemas';

function Body({ group, me }: { group: Group; me: string }) {
  const t = useTranslations('groups');
  const format = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [taken, setTaken] = useState<RollCall[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isOrganizer = group.members.some((m) => m.user_id === me && m.role === 'organizer');

  const remove = useMutation({
    mutationFn: () => deleteGroup(group.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: groupsKey });
      router.push('/groups');
    },
  });

  const data = useMemo<GroupMapData>(
    () => ({
      line: (group.trail ?? group.plan)?.geometry?.coordinates ?? null,
      meetingPoint: group.meeting_point ?? null,
      checkpoints: group.checkpoints,
    }),
    [group.trail, group.plan, group.meeting_point, group.checkpoints],
  );
  const names = useMemo(
    () => new Map(group.members.map((member) => [member.user_id, member.display_name])),
    [group.members],
  );
  const checkpoints = [...group.checkpoints].sort((a, b) => a.order - b.order);
  const trailName = summaryName(group.trail);
  const planName = summaryName(group.plan);
  const history = group.roll_calls ?? taken;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <p>
          <Link href="/groups" className="underline">
            {t('detail.back')}
          </Link>
        </p>
        <h1 className="text-3xl font-bold">{group.name}</h1>
        <p>
          {format.dateTime(new Date(group.start_at), { dateStyle: 'full', timeStyle: 'short' })}
        </p>
      </div>
      <NoTrackingNotice />

      <section aria-labelledby="group-plan" className="flex flex-col gap-3">
        <h2 id="group-plan" className="text-xl font-semibold">
          {t('detail.plan')}
        </h2>
        <dl className="grid gap-1">
          {trailName ? (
            <div>
              <dt className="inline font-medium">{t('detail.trail')}: </dt>
              <dd className="inline">{trailName}</dd>
            </div>
          ) : null}
          {planName ? (
            <div>
              <dt className="inline font-medium">{t('detail.planName')}: </dt>
              <dd className="inline">{planName}</dd>
            </div>
          ) : null}
          <div>
            <dt className="inline font-medium">{t('detail.meetingPoint')}: </dt>
            <dd className="inline">
              {group.meeting_point
                ? `${group.meeting_point.label ?? ''} (${group.meeting_point.lat.toFixed(5)}, ${group.meeting_point.lon.toFixed(5)})`.trim()
                : t('detail.unknown')}
            </dd>
          </div>
        </dl>
        {!trailName && !planName ? <p>{t('detail.noRoute')}</p> : null}
        <GroupMap data={data} />
        {group.notes ? (
          <div>
            <h3 className="font-medium">{t('detail.notes')}</h3>
            <p className="whitespace-pre-line">{group.notes}</p>
          </div>
        ) : null}
        <div>
          <h3 className="font-medium">{t('checkpoints.title')}</h3>
          {checkpoints.length === 0 ? (
            <p>{t('checkpoints.empty')}</p>
          ) : (
            <ol className="list-decimal pl-6">
              {checkpoints.map((point) => (
                <li key={point.id}>
                  {point.name} ({point.lat.toFixed(5)}, {point.lon.toFixed(5)})
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <MemberList group={group} me={me} onLeft={() => router.push('/groups')} />

      {isOrganizer ? (
        <>
          <InviteButton groupId={group.id} />
          <CheckpointEditor
            key={group.checkpoints.map((point) => point.id).join(',')}
            groupId={group.id}
            checkpoints={group.checkpoints}
          />
        </>
      ) : null}

      <RollCallHistory calls={history} checkpoints={group.checkpoints} names={names} />
      {isOrganizer ? (
        <RollCallForm group={group} onTaken={(call) => setTaken((current) => [...current, call])} />
      ) : null}

      {isOrganizer ? (
        <section aria-labelledby="group-delete" className="flex flex-col gap-2">
          <h2 id="group-delete" className="text-xl font-semibold">
            {t('delete.title')}
          </h2>
          {remove.isError ? <Callout variant="critical" title={t('errors.deleteFailed')} /> : null}
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <p>{t('delete.confirm')}</p>
              <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
                {t('delete.yes')}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                {t('delete.no')}
              </Button>
            </div>
          ) : (
            <div>
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                {t('delete.button')}
              </Button>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}

function Loaded({ id, me }: { id: string; me: string }) {
  const t = useTranslations('groups');
  const query = useQuery({
    queryKey: groupKey(id),
    queryFn: ({ signal }) => getGroup(id, signal),
    retry: false,
  });
  if (query.isPending) return <p role="status">{t('detail.loading')}</p>;
  if (query.error instanceof ApiError) {
    if (query.error.code === 'not_a_member') {
      return <Callout variant="warning" title={t('errors.notMember')} />;
    }
    if (query.error.status === 404)
      return <Callout variant="warning" title={t('errors.notFound')} />;
  }
  if (query.isError) return <Callout variant="critical" title={t('errors.loadFailed')} />;
  return <Body group={query.data} me={me} />;
}

/** `/groups/[id]`: the plan, the members with their RSVP, checkpoints and roll calls. */
export function GroupDetail({ id }: { id: string }) {
  return (
    <GroupsGate next={`/groups/${id}`}>{(user) => <Loaded id={id} me={user.id} />}</GroupsGate>
  );
}
