'use client';

import { Button, Callout } from '@montaro/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { groupsKey, joinGroup } from './client';
import { GroupsGate } from './GroupsGate';
import { NoTrackingNotice } from './NoTrackingNotice';

function problemKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'invite_expired' || error.status === 410) return 'inviteExpired';
    if (error.code === 'group_full') return 'groupFull';
    if (error.status === 404) return 'inviteInvalid';
  }
  return 'joinFailed';
}

function Join({ token }: { token: string | null }) {
  const t = useTranslations('groups');
  const router = useRouter();
  const queryClient = useQueryClient();
  const join = useMutation({
    mutationFn: () => joinGroup(token ?? ''),
    onSuccess: async (group) => {
      await queryClient.invalidateQueries({ queryKey: groupsKey });
      router.push(`/groups/${group.id}`);
    },
  });
  const finished =
    join.error instanceof ApiError && join.error.status >= 400 && join.error.status < 500;

  return (
    <section className="mx-auto flex max-w-md flex-col gap-4 py-6">
      <h1 className="text-2xl font-bold">{t('join.title')}</h1>
      <p>{t('join.text')}</p>
      <NoTrackingNotice />
      {!token ? <Callout variant="critical" title={t('errors.inviteInvalid')} /> : null}
      {join.error ? (
        <Callout variant="critical" title={t(`errors.${problemKey(join.error)}`)} />
      ) : null}
      {token && !finished ? (
        <div>
          <Button onClick={() => join.mutate()} disabled={join.isPending}>
            {join.isPending ? t('join.joining') : t('join.button')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** `/groups/join?token=`: after signing in, the person confirms and joins the tour. */
export function JoinGroup({ token }: { token: string | null }) {
  const next = token ? `/groups/join?token=${encodeURIComponent(token)}` : '/groups/join';
  return <GroupsGate next={next}>{() => <Join token={token} />}</GroupsGate>;
}
