'use client';

import { Button, Callout, Dialog, EmptyState, Input, Skeleton, Tabs } from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { RulesGate } from '../safety/RulesGate';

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

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** The text of an error of the friends API; never a success message. */
export function friendErrorKey(error: unknown): 'notAllowed' | 'tooMany' | 'failed' {
  if (error instanceof ApiError) {
    if (error.code === 'friend_requests_not_allowed') return 'notAllowed';
    if (error.status === 429) return 'tooMany';
  }
  return 'failed';
}

function Avatar({ user }: { user: FriendAuthor }) {
  const initial = Array.from(user.display_name)[0]?.toUpperCase() ?? '?';
  return user.avatar ? (
    // eslint-disable-next-line @next/next/no-img-element -- a small avatar from the media bucket
    <img
      src={user.avatar}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      className="community-avatar-ring size-12 shrink-0 rounded-full bg-surface-muted object-cover"
    />
  ) : (
    <span
      aria-hidden="true"
      className="community-avatar-ring flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-lg font-bold text-on-brand"
    >
      {initial}
    </span>
  );
}

function Person({
  user,
  handle,
  note,
  children,
}: {
  user: FriendAuthor;
  handle: string | null | undefined;
  note?: string;
  children?: ReactNode;
}) {
  const t = useTranslations('community-friends');
  return (
    <li className="community-rise mt-ease flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface p-3 shadow-card hover:bg-surface-muted/50">
      <Avatar user={user} />
      <div className="flex min-w-0 flex-1 flex-col">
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
          {note ? ` · ${note}` : ''}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

function ListSkeleton() {
  const t = useTranslations('community-friends');
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-[72px]" label={t('loading')} />
      <Skeleton className="h-[72px]" />
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('community-friends');
  return (
    <div className="flex flex-col items-start gap-2">
      <Callout variant="critical" title={t('loadError')} />
      <Button type="button" variant="secondary" onClick={onRetry}>
        {t('retry')}
      </Button>
    </div>
  );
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
        label={t('friends.filter')}
        placeholder={t('friends.filter')}
        value={q}
        maxLength={80}
        onChange={(e) => setQ(e.target.value)}
      />
      <ActionError error={actions.remove.error} />
      {list.isPending ? <ListSkeleton /> : null}
      {list.isError ? <LoadError onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        debounced ? (
          <p className="text-text-muted">{t('friends.noMatch')}</p>
        ) : (
          <EmptyState
            illustration="/illustrations/groups.svg"
            title={t('friends.empty.title')}
            description={t('friends.empty.text')}
          />
        )
      ) : null}
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <Person
            key={item.user.id}
            user={item.user}
            handle={item.handle}
            note={t('friends.since', {
              date: format.dateTime(new Date(item.since), { dateStyle: 'medium' }),
            })}
          >
            <Button asChild variant="secondary">
              <Link href={`/community/messages?to=${encodeURIComponent(item.user.id)}`}>
                {t('message')}
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setRemoving({ id: item.user.id, name: item.user.display_name })}
            >
              {t('friends.remove')}
            </Button>
          </Person>
        ))}
      </ul>
      <Dialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t('friends.confirm.title')}
        description={t('friends.confirm.text', { name: removing?.name ?? '' })}
        closeLabel={t('close')}
      >
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setRemoving(null)}>
            {t('friends.confirm.keep')}
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={actions.remove.isPending}
            onClick={() => {
              if (removing)
                actions.remove.mutate(removing.id, { onSettled: () => setRemoving(null) });
            }}
          >
            {t('friends.confirm.remove')}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function ReceivedTab() {
  const t = useTranslations('community-friends');
  const format = useFormatter();
  const actions = useFriendActions();
  const list = useQuery({ queryKey: receivedKey, queryFn: ({ signal }) => listReceived(signal) });
  const items = list.data?.items ?? [];
  const busy = actions.accept.isPending || actions.decline.isPending;
  return (
    <div className="flex flex-col gap-3">
      <ActionError error={actions.accept.error ?? actions.decline.error} />
      {list.isPending ? <ListSkeleton /> : null}
      {list.isError ? <LoadError onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        <EmptyState
          illustration="/illustrations/groups.svg"
          title={t('received.empty.title')}
          description={t('received.empty.text')}
        />
      ) : null}
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <Person
            key={item.user.id}
            user={item.user}
            handle={item.handle}
            note={format.relativeTime(new Date(item.since))}
          >
            <Button
              type="button"
              disabled={busy}
              onClick={() => actions.accept.mutate(item.user.id)}
            >
              {t('accept')}
            </Button>
            <Button
              type="button"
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
  const actions = useFriendActions();
  const list = useQuery({ queryKey: sentKey, queryFn: ({ signal }) => listSent(signal) });
  const items = list.data?.items ?? [];
  return (
    <div className="flex flex-col gap-3">
      <ActionError error={actions.cancel.error} />
      {list.isPending ? <ListSkeleton /> : null}
      {list.isError ? <LoadError onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && items.length === 0 ? (
        <EmptyState
          illustration="/illustrations/groups.svg"
          title={t('sent.empty.title')}
          description={t('sent.empty.text')}
        />
      ) : null}
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <Person
            key={item.user.id}
            user={item.user}
            handle={item.handle}
            note={format.relativeTime(new Date(item.since))}
          >
            <Button
              type="button"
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
      <span className="flex min-h-11 items-center rounded-full bg-surface-muted px-3 text-sm font-semibold text-text-muted">
        {t('state.friend')}
      </span>
    );
  if (person.relation === 'request_sent') {
    return (
      <>
        <span className="flex min-h-11 items-center rounded-full bg-surface-muted px-3 text-sm font-semibold text-text-muted">
          {t('state.sent')}
        </span>
        <Button
          type="button"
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
          type="button"
          disabled={actions.accept.isPending}
          onClick={() => actions.accept.mutate(id)}
        >
          {t('accept')}
        </Button>
        <Button
          type="button"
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
      <span className="flex min-h-11 items-center text-text-muted">{t('state.noRequests')}</span>
    );
  }
  return <AddFriendButton userId={id} actions={actions} />;
}

/**
 * "Add": the API refuses a friend request until the community rules are accepted (#1374), so the
 * first request opens the rules dialog and is sent once they are accepted.
 */
export function AddFriendButton({
  userId,
  actions,
}: {
  userId: string;
  actions: ReturnType<typeof useFriendActions>;
}) {
  const t = useTranslations('community-friends');
  return (
    <RulesGate>
      {(requestRules, loading) => (
        <Button
          type="button"
          disabled={actions.add.isPending || loading}
          onClick={() => requestRules(() => actions.add.mutate(userId))}
        >
          {t('add')}
        </Button>
      )}
    </RulesGate>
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
        label={t('find.label')}
        placeholder={t('find.label')}
        hint={t('find.hint', { min: MIN_SEARCH })}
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
          {search.isError ? <LoadError onRetry={() => void search.refetch()} /> : null}
          {search.isSuccess && results.length === 0 ? (
            <p className="text-text-muted">{t('find.none')}</p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {results.map((person) => (
              <Person key={person.user.id} user={person.user} handle={person.handle}>
                <RelationAction person={person} actions={actions} />
              </Person>
            ))}
          </ul>
        </section>
      ) : (
        <section aria-labelledby="friends-suggestions" className="flex flex-col gap-2">
          <h2 id="friends-suggestions" className="text-lg font-semibold">
            {t('suggestions.title')}
          </h2>
          <p className="text-text-muted">{t('suggestions.hint')}</p>
          {suggestions.isPending ? <ListSkeleton /> : null}
          {suggestions.isError ? <LoadError onRetry={() => void suggestions.refetch()} /> : null}
          {suggestions.isSuccess && suggested.length === 0 ? (
            <p className="text-text-muted">{t('suggestions.none')}</p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {suggested.map((item) => (
              <Person
                key={item.user.id}
                user={item.user}
                handle={item.handle}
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
      <div className="mx-auto max-w-2xl p-6">
        <Callout variant="info" title={t('loginRequired')}>
          <Link
            href={`/login?next=${encodeURIComponent('/community/friends')}`}
            className="underline"
          >
            {t('login')}
          </Link>
        </Callout>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 md:p-6">
      <h1 className="text-3xl font-bold">{t('title')}</h1>
      <p className="text-text-muted">{t('intro')}</p>
      <Tabs
        label={t('tabsLabel')}
        items={[
          { value: 'friends', label: t('tabs.friends'), content: <FriendsTab /> },
          {
            value: 'received',
            label:
              receivedCount > 0
                ? t('tabs.receivedCount', { count: receivedCount })
                : t('tabs.received'),
            content: <ReceivedTab />,
          },
          { value: 'sent', label: t('tabs.sent'), content: <SentTab /> },
          { value: 'find', label: t('tabs.find'), content: <FindTab /> },
        ]}
      />
    </div>
  );
}
