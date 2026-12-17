'use client';

import { Input, Skeleton } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  acceptRequest,
  cancelRequest,
  declineRequest,
  type FriendAuthor,
  type FriendUser,
  friendsKey,
  friendsListKey,
  listFriends,
  listReceived,
  listSent,
  listSuggestions,
  MIN_SEARCH,
  receivedKey,
  removeFriend,
  searchKey,
  searchPeople,
  sendRequest,
  sentKey,
  suggestionsKey,
} from './api';
import { CommunityShell } from '../CommunityShell';
import { Avatar } from '../shared';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Icon,
  type IconName,
  LoadError,
  LoginCard,
  PageHeader,
  pageClass,
  QuietNote,
  SectionTitle,
  Tabs,
} from '../ui';

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** The text of an error of the friends API; never a success message. */
export function friendErrorKey(
  error: unknown,
): 'notAllowed' | 'tooMany' | 'suspended' | 'failed' {
  if (error instanceof ApiError) {
    if (error.code === 'friend_requests_not_allowed') return 'notAllowed';
    if (error.code === 'account_banned') return 'suspended';
    if (error.status === 429) return 'tooMany';
  }
  return 'failed';
}

function Person({
  user,
  handle,
  note,
  noteIcon = 'clock',
  children,
}: {
  user: FriendAuthor;
  handle: string | null | undefined;
  note?: string;
  noteIcon?: IconName;
  children?: ReactNode;
}) {
  const t = useTranslations('community-friends');
  return (
    <li className="community-card community-card-link community-rise flex flex-wrap items-center gap-x-3 gap-y-3 p-3 sm:p-4">
      <Avatar author={user} size={52} ring />
      <div className="flex min-w-[9rem] flex-1 flex-col gap-0.5">
        {handle ? (
          <Link
            href={`/community/u/${encodeURIComponent(handle)}`}
            className="truncate font-semibold underline-offset-2 hover:underline"
          >
            {user.display_name}
          </Link>
        ) : (
          <span className="truncate font-semibold">{user.display_name}</span>
        )}
        <span className="truncate text-sm text-text-muted">
          {handle ? `@${handle}` : t('noHandle')}
        </span>
        {note ? (
          <span className="flex min-w-0 items-center gap-1 text-xs text-text-muted">
            <Icon name={noteIcon} className="size-3.5" />
            <span className="truncate">{note}</span>
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:pl-16">{children}</div>
    </li>
  );
}

function ListSkeleton() {
  const t = useTranslations('community-friends');
  return (
    <div className="community-shimmer flex flex-col gap-3">
      <Skeleton className="h-[84px] rounded-[20px]" label={t('loading')} />
      <Skeleton className="h-[84px] rounded-[20px]" />
    </div>
  );
}

function FriendsLoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('community-friends');
  return <LoadError title={t('loadError')} retry={t('retry')} onRetry={onRetry} />;
}

/** The actions on people; each one refreshes every list, and a failure is shown as it is. */
export function useFriendActions() {
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: friendsKey });
    void client.invalidateQueries({ queryKey: ['community', 'friends-pick'] });
    void client.invalidateQueries({ queryKey: ['community', 'profile'] });
  };
  const options = { onSettled: refresh };
  return {
    add: useMutation({ mutationFn: sendRequest, ...options }),
    accept: useMutation({ mutationFn: acceptRequest, ...options }),
    decline: useMutation({ mutationFn: declineRequest, ...options }),
    cancel: useMutation({ mutationFn: cancelRequest, ...options }),
    remove: useMutation({ mutationFn: removeFriend, ...options }),
  };
}

export function ActionError({ error }: { error: unknown }) {
  const t = useTranslations('community-friends');
  if (!error) return null;
  return (
    <p role="alert" className="font-semibold text-critical-text">
      {t(`errors.${friendErrorKey(error)}`)}
    </p>
  );
}

function FriendsTab() {
  const t = useTranslations('community-friends');
  const format = useFormatter();
  const actions = useFriendActions();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(timer);
  }, [q]);
  const list = useQuery({
    queryKey: friendsListKey(debounced),
    queryFn: ({ signal }) => listFriends(debounced, signal),
  });
  const items = list.data?.items ?? [];
  return (
    <div className="flex flex-col gap-3">
      <Input
        variant="search"
        className="community-field !rounded-full !shadow-none ring-0 focus-within:ring-0"
        label={t('friends.filter')}
        placeholder={t('friends.filter')}
        value={q}
        maxLength={80}
        onChange={(e) => setQ(e.target.value)}
      />
      {list.isPending ? <ListSkeleton /> : null}
      {list.isError ? <FriendsLoadError onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        debounced ? (
          <QuietNote icon="search">{t('friends.noMatch')}</QuietNote>
        ) : (
          <EmptyState
            illustration="/illustrations/groups.svg"
            title={t('friends.empty.title')}
            description={t('friends.empty.text')}
          />
        )
      ) : null}
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <Person
            key={item.user.id}
            user={item.user}
            handle={item.handle}
            noteIcon="calendar"
            note={t('friends.since', {
              date: format.dateTime(new Date(item.since), { dateStyle: 'medium' }),
            })}
          >
            <Button asChild variant="secondary" size="sm" icon={<Icon name="chat" className="size-4" />}>
              <Link href={`/community/messages?to=${encodeURIComponent(item.user.id)}`}>
                {t('message')}
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              icon={<Icon name="close" className="size-4" />}
              onClick={() => {
                actions.remove.reset();
                setRemoving({ id: item.user.id, name: item.user.display_name });
              }}
            >
              {t('friends.remove')}
            </Button>
          </Person>
        ))}
      </ul>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t('friends.confirm.title')}
        text={t('friends.confirm.text', { name: removing?.name ?? '' })}
        confirm={t('friends.confirm.remove')}
        cancel={t('friends.confirm.keep')}
        pending={actions.remove.isPending}
        error={actions.remove.error ? t(`errors.${friendErrorKey(actions.remove.error)}`) : null}
        onConfirm={() => {
          if (removing) actions.remove.mutate(removing.id, { onSuccess: () => setRemoving(null) });
        }}
      />
    </div>
  );
}

function ReceivedTab() {
  const t = useTranslations('community-friends');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const actions = useFriendActions();
  const list = useQuery({ queryKey: receivedKey, queryFn: ({ signal }) => listReceived(signal) });
  const items = list.data?.items ?? [];
  const busy = actions.accept.isPending || actions.decline.isPending;
  return (
    <div className="flex flex-col gap-3">
      <ActionError error={actions.accept.error ?? actions.decline.error} />
      {list.isPending ? <ListSkeleton /> : null}
      {list.isError ? <FriendsLoadError onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        <EmptyState
          illustration="/illustrations/groups.svg"
          title={t('received.empty.title')}
          description={t('received.empty.text')}
        />
      ) : null}
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <Person
            key={item.user.id}
            user={item.user}
            handle={item.handle}
            note={format.relativeTime(new Date(item.since), now)}
          >
            <Button
              icon={<Icon name="check" className="size-4" />}
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => actions.accept.mutate(item.user.id)}
            >
              {t('accept')}
            </Button>
            <Button
              icon={<Icon name="close" className="size-4" />}
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => actions.decline.mutate(item.user.id)}
            >
              {t('decline')}
            </Button>
          </Person>
        ))}
      </ul>
    </div>
  );
}

function SentTab() {
  const t = useTranslations('community-friends');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const actions = useFriendActions();
  const list = useQuery({ queryKey: sentKey, queryFn: ({ signal }) => listSent(signal) });
  const items = list.data?.items ?? [];
  return (
    <div className="flex flex-col gap-3">
      <ActionError error={actions.cancel.error} />
      {list.isPending ? <ListSkeleton /> : null}
      {list.isError ? <FriendsLoadError onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        <EmptyState
          illustration="/illustrations/groups.svg"
          title={t('sent.empty.title')}
          description={t('sent.empty.text')}
        />
      ) : null}
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <Person
            key={item.user.id}
            user={item.user}
            handle={item.handle}
            note={format.relativeTime(new Date(item.since), now)}
          >
            <Button
              icon={<Icon name="close" className="size-4" />}
              type="button"
              size="sm"
              variant="secondary"
              disabled={actions.cancel.isPending}
              onClick={() => actions.cancel.mutate(item.user.id)}
            >
              {t('cancel')}
            </Button>
          </Person>
        ))}
      </ul>
    </div>
  );
}

/** How things stand with a person, where there is nothing to press. */
export const stateClass =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-muted px-3.5 text-sm font-semibold text-text-muted';

function RelationAction({
  person,
  actions,
}: {
  person: FriendUser;
  actions: ReturnType<typeof useFriendActions>;
}) {
  const t = useTranslations('community-friends');
  const id = person.user.id;
  if (person.relation === 'friend')
    return (
      <span className={stateClass}>
        <Icon name="check" className="size-4" />
        {t('state.friend')}
      </span>
    );
  if (person.relation === 'request_sent') {
    return (
      <>
        <span className={stateClass}>
          <Icon name="clock" className="size-4" />
          {t('state.sent')}
        </span>
        <Button
          icon={<Icon name="close" className="size-4" />}
          type="button"
          size="sm"
          variant="ghost"
          disabled={actions.cancel.isPending}
          onClick={() => actions.cancel.mutate(id)}
        >
          {t('cancel')}
        </Button>
      </>
    );
  }
  if (person.relation === 'request_received') {
    return (
      <>
        <Button
          icon={<Icon name="check" className="size-4" />}
          type="button"
          size="sm"
          disabled={actions.accept.isPending}
          onClick={() => actions.accept.mutate(id)}
        >
          {t('accept')}
        </Button>
        <Button
          icon={<Icon name="close" className="size-4" />}
          type="button"
          size="sm"
          variant="secondary"
          disabled={actions.decline.isPending}
          onClick={() => actions.decline.mutate(id)}
        >
          {t('decline')}
        </Button>
      </>
    );
  }
  if (!person.can_request) {
    return (
      <span className={stateClass}>
        <Icon name="lock" className="size-4" />
        {t('state.noRequests')}
      </span>
    );
  }
  return <AddFriendButton userId={id} actions={actions} />;
}

/** "Add": sends a friend request. */
export function AddFriendButton({
  userId,
  actions,
  size = 'sm',
}: {
  size?: 'sm' | 'md';
  userId: string;
  actions: ReturnType<typeof useFriendActions>;
}) {
  const t = useTranslations('community-friends');
  return (
    <Button
      type="button"
      size={size}
      icon={<Icon name="addPerson" className="size-4" />}
      loading={actions.add.isPending && actions.add.variables === userId}
      disabled={actions.add.isPending}
      onClick={() => actions.add.mutate(userId)}
    >
      {t('add')}
    </Button>
  );
}

function FindTab() {
  const t = useTranslations('community-friends');
  const actions = useFriendActions();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 350);
    return () => clearTimeout(timer);
  }, [q]);
  const searching = debounced.length >= MIN_SEARCH;
  const search = useQuery({
    queryKey: searchKey(debounced),
    queryFn: ({ signal }) => searchPeople(debounced, signal),
    enabled: searching,
    retry: (count, error) =>
      !(error instanceof ApiError && [401, 403].includes(error.status)) && count < 2,
  });
  const suggestions = useQuery({
    queryKey: suggestionsKey,
    queryFn: ({ signal }) => listSuggestions(signal),
  });
  const results = search.data?.items ?? [];
  const suggested = suggestions.data?.items ?? [];
  return (
    <div className="flex flex-col gap-4">
      <Input
        variant="search"
        className="community-field !rounded-full !shadow-none ring-0 focus-within:ring-0"
        label={t('find.label')}
        placeholder={t('find.label')}
        hint={q.trim().length < MIN_SEARCH ? t('find.hint', { min: MIN_SEARCH }) : undefined}
        value={q}
        maxLength={80}
        onChange={(e) => setQ(e.target.value)}
      />
      <ActionError
        error={
          actions.add.error ?? actions.accept.error ?? actions.decline.error ?? actions.cancel.error
        }
      />
      {searching ? (
        <section aria-label={t('find.results')} className="flex flex-col gap-2">
          {search.isPending ? <ListSkeleton /> : null}
          {search.isError ? <FriendsLoadError onRetry={() => void search.refetch()} /> : null}
          {search.isSuccess && results.length === 0 ? (
            <QuietNote icon="search">{t('find.none')}</QuietNote>
          ) : null}
          <ul className="flex flex-col gap-3">
            {results.map((person) => (
              <Person key={person.user.id} user={person.user} handle={person.handle}>
                <RelationAction person={person} actions={actions} />
              </Person>
            ))}
          </ul>
        </section>
      ) : (
        <section aria-labelledby="friends-suggestions" className="flex flex-col gap-3">
          <SectionTitle id="friends-suggestions" icon="people" tone="people">
            {t('suggestions.title')}
          </SectionTitle>
          <p className="text-sm text-text-muted">{t('suggestions.hint')}</p>
          {suggestions.isPending ? <ListSkeleton /> : null}
          {suggestions.isError ? <FriendsLoadError onRetry={() => void suggestions.refetch()} /> : null}
          {suggestions.isSuccess && suggested.length === 0 ? (
            <QuietNote icon="people">{t('suggestions.none')}</QuietNote>
          ) : null}
          <ul className="flex flex-col gap-3">
            {suggested.map((item) => (
              <Person
                key={item.user.id}
                user={item.user}
                handle={item.handle}
                noteIcon="people"
                note={t('suggestions.mutual')}
              >
                <AddFriendButton userId={item.user.id} actions={actions} />
              </Person>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** `/community/friends`: friends, requests received and sent, and finding people (#1375). */
export function FriendsPage() {
  return (
    <CommunityShell>
      <Friends />
    </CommunityShell>
  );
}

function Friends() {
  const t = useTranslations('community-friends');
  // The received requests tell who is signed in and give the count of the tab.
  const received = useQuery({
    queryKey: receivedKey,
    queryFn: ({ signal }) => listReceived(signal),
    retry: (count, error) => !isUnauthorized(error) && count < 2,
  });
  const unauthorized = isUnauthorized(received.error);
  const receivedCount = received.data?.items.length ?? 0;

  if (unauthorized) {
    return (
      <LoginCard title={t('loginRequired')} action={t('login')} next="/community/friends" />
    );
  }

  return (
    <div className={`${pageClass} max-w-3xl md:mx-0`}>
      <PageHeader title={t('title')} intro={t('intro')} />
      <Tabs
        label={t('tabsLabel')}
        items={[
          {
            value: 'friends',
            label: t('tabs.friends'),
            icon: <Icon name="people" className="size-[18px]" />,
            content: <FriendsTab />,
          },
          {
            value: 'received',
            label:
              receivedCount > 0
                ? t('tabs.receivedCount', { count: receivedCount })
                : t('tabs.received'),
            icon: <Icon name="inbox" className="size-[18px]" />,
            content: <ReceivedTab />,
          },
          {
            value: 'sent',
            label: t('tabs.sent'),
            icon: <Icon name="send" className="size-[18px]" />,
            content: <SentTab />,
          },
          {
            value: 'find',
            label: t('tabs.find'),
            icon: <Icon name="search" className="size-[18px]" />,
            content: <FindTab />,
          },
        ]}
      />
    </div>
  );
}
