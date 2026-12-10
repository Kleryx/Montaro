'use client';

import { Badge, Button, Callout, EmptyState, Input, Skeleton } from '@montaro/ui';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { AdminSection } from '../admin-shell/AdminSection';
import { AdminPageHeader } from '../admin-shell/ui';

import { listUsers, usersKey } from './client';
import { RolesDialog } from './RolesDialog';
import type { AdminUser } from './schemas';

function useDebounced(value: string, delay = 300): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function UserRow({ user }: { user: AdminUser }) {
  const t = useTranslations('admin');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-semibold">{user.display_name}</p>
        <p className="truncate text-sm text-text-muted">{user.email}</p>
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={t('users.rolesOf', { name: user.display_name })}>
          {user.roles.length === 0 ? (
            <li className="text-sm text-text-muted">{t('users.noRoles')}</li>
          ) : (
            user.roles.map((entry) => (
              <li key={`${entry.role}:${entry.scope?.id ?? ''}`}>
                <Badge tone="brand">
                  {t(`users.roles.${entry.role}`)}
                  {entry.scope ? ` · ${t(`users.scope.type.${entry.scope.type}`)}` : ''}
                </Badge>
              </li>
            ))
          )}
        </ul>
        {user.banned_until ? (
          <p className="mt-2">
            <Badge tone="critical">
              {t('users.banned', {
                date: format.dateTime(new Date(user.banned_until), { dateStyle: 'medium' }),
              })}
            </Badge>
          </p>
        ) : null}
      </div>
      <Button variant="secondary" onClick={() => setOpen(true)} aria-label={t('users.editFor', { name: user.display_name })}>
        {t('users.edit')}
      </Button>
      {open ? <RolesDialog user={user} open={open} onOpenChange={setOpen} /> : null}
    </li>
  );
}

/** `/admin/users`: search users and edit their roles (admin only). */
export function UsersPage() {
  const t = useTranslations('admin');
  const [text, setText] = useState('');
  const q = useDebounced(text);
  const users = useInfiniteQuery({
    queryKey: usersKey(q.trim()),
    queryFn: ({ pageParam, signal }) => listUsers(q, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    placeholderData: keepPreviousData,
  });
  const items = users.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <AdminSection path="users">
      <AdminPageHeader title={t('users.title')} />
      <div className="mt-4">
        <Input
          type="search"
          label={t('users.search')}
          hint={t('users.searchHint')}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="mt-4" aria-live="polite">
        {users.isPending ? <Skeleton className="h-32" label={t('access.loading')} /> : null}
        {users.isError ? (
          <Callout variant="critical" title={t('users.loadFailed')}>
            <Button variant="secondary" onClick={() => void users.refetch()}>
              {t('users.retry')}
            </Button>
          </Callout>
        ) : null}
        {users.isSuccess && items.length === 0 ? (
          <EmptyState illustration="/illustrations/admin.svg" title={t('users.empty')} headingLevel={2} />
        ) : null}
        {items.length > 0 ? (
          <ul className="space-y-2">
            {items.map((user) => (
              <UserRow key={user.id} user={user} />
            ))}
          </ul>
        ) : null}
        {users.hasNextPage ? (
          <div className="mt-4">
            <Button
              variant="secondary"
              onClick={() => void users.fetchNextPage()}
              disabled={users.isFetchingNextPage}
            >
              {t('users.loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
    </AdminSection>
  );
}
