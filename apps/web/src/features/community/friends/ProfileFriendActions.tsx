'use client';

import { Button } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { searchKey, searchPeople } from './api';
import { ActionError, useFriendActions } from './FriendsPage';

/**
 * "Add friend" and "Message" on a public profile (#1375). The state of the friendship comes from
 * the friends search by handle (the only place the API gives it); until it is known, no friend
 * button is shown, and a failure to read it is said, not hidden.
 */
export function ProfileFriendActions({
  userId,
  handle,
  following,
}: {
  userId: string;
  handle: string;
  following: boolean;
}) {
  const t = useTranslations('community-friends');
  const actions = useFriendActions();
  const state = useQuery({
    queryKey: searchKey(handle),
    queryFn: ({ signal }) => searchPeople(handle, signal),
    retry: (count, error) => !(error instanceof ApiError && [401, 403].includes(error.status)) && count < 2,
  });
  const person = state.data?.items.find((item) => item.user.id === userId);
  const relation = person?.relation;
  const notListed = state.error instanceof ApiError && state.error.code === 'not_listed';
  const failed = state.isError && !notListed;
  const canMessage = relation === 'friend' || following;

  return (
    <>
      {person && relation === 'none' && person.can_request ? (
        <Button type="button" disabled={actions.add.isPending} onClick={() => actions.add.mutate(userId)}>
          {t('add')}
        </Button>
      ) : null}
      {person && relation === 'none' && !person.can_request ? (
        <p className="flex min-h-11 items-center text-text-muted">{t('state.noRequests')}</p>
      ) : null}
      {relation === 'request_sent' ? (
        <>
          <p className="flex min-h-11 items-center text-text-muted">{t('state.sent')}</p>
          <Button type="button" variant="ghost" disabled={actions.cancel.isPending} onClick={() => actions.cancel.mutate(userId)}>
            {t('cancel')}
          </Button>
        </>
      ) : null}
      {relation === 'request_received' ? (
        <>
          <Button type="button" disabled={actions.accept.isPending} onClick={() => actions.accept.mutate(userId)}>
            {t('accept')}
          </Button>
          <Button type="button" variant="secondary" disabled={actions.decline.isPending} onClick={() => actions.decline.mutate(userId)}>
            {t('decline')}
          </Button>
        </>
      ) : null}
      {relation === 'friend' ? (
        <p className="flex min-h-11 items-center font-semibold">{t('state.friend')}</p>
      ) : null}
      {canMessage ? (
        <Button asChild variant="secondary">
          <Link href={`/community/messages?to=${encodeURIComponent(userId)}`}>{t('message')}</Link>
        </Button>
      ) : null}
      {notListed ? (
        <p className="flex min-h-11 items-center text-sm text-text-muted">
          {t('profile.notListed')}{' '}
          <Link href="/account/privacy" className="ml-1 underline">
            {t('find.notListedLink')}
          </Link>
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="flex min-h-11 items-center text-sm font-semibold text-critical-text">
          {t('profile.stateError')}
        </p>
      ) : null}
      <ActionError error={actions.add.error ?? actions.accept.error ?? actions.decline.error ?? actions.cancel.error} />
    </>
  );
}
