'use client';

import { Button, Callout, EmptyState, FilterChip, Skeleton } from '@montaro/ui';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  deleteNotification,
  FILTERS,
  type Filter,
  inboxKey,
  listNotifications,
  markAllRead,
  markRead,
  menuKey,
  type Notification,
  type NotificationsPage as Page,
  safePath,
  unreadKey,
} from './api';
import { NotificationContent } from './NotificationContent';

type Pages = InfiniteData<Page, string | null>;

function Row({
  item,
  onRead,
  onDelete,
  busy,
  index,
}: {
  index: number;
  item: Notification;
  onRead: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const t = useTranslations('notifications');
  const href = safePath(item.url);
  const unread = item.read_at === null;
  const body = 'flex min-w-0 flex-1 items-start gap-3 p-3';
  return (
    <li
      style={{ '--community-delay': `${Math.min(index, 8) * 30}ms` } as CSSProperties}
      className={`community-rise mt-ease flex items-stretch rounded-card border shadow-card ${
        unread ? 'border-brand/40 bg-surface' : 'border-border bg-surface-muted/50'
      }`}
    >
      {href ? (
        <Link href={href} onClick={unread ? onRead : undefined} className={`${body} mt-ease rounded-card hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus`}>
          <NotificationContent item={item} />
        </Link>
      ) : (
        <div className={body}>
          <NotificationContent item={item} />
        </div>
      )}
      <div className="flex shrink-0 flex-col justify-center gap-1 p-1">
        {unread ? (
          <button
            type="button"
            disabled={busy}
            onClick={onRead}
            className="mt-press mt-ease min-h-11 rounded-lg px-3 text-sm font-semibold hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
          >
            {t('markRead')}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          aria-label={t('delete')}
          className="mt-press mt-ease min-h-11 rounded-lg px-3 text-sm text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
        >
          {t('delete')}
        </button>
      </div>
    </li>
  );
}

/**
 * `/notifications`: the full inbox, newest first, with filters (all, unread, one category),
 * mark as read, delete and endless scrolling. The API filters only unread; a category filter is
 * applied on the pages already loaded and keeps loading the next ones while the list is short.
 */
export function NotificationsPage() {
  const t = useTranslations('notifications');
  const client = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const onlyUnread = filter === 'unread';

  const list = useInfiniteQuery({
    queryKey: [...inboxKey, onlyUnread ? 'unread' : 'all'],
    queryFn: ({ pageParam, signal }) =>
      listNotifications({ unread: onlyUnread, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });

  const settle = () => {
    void client.invalidateQueries({ queryKey: unreadKey });
    void client.invalidateQueries({ queryKey: menuKey });
    void client.invalidateQueries({ queryKey: inboxKey });
  };
  const patch = (change: (items: Notification[]) => Notification[]) =>
    client.setQueriesData<Pages>({ queryKey: inboxKey }, (data) =>
      data
        ? { ...data, pages: data.pages.map((page) => ({ ...page, items: change(page.items) })) }
        : data,
    );
  const read = useMutation({
    mutationFn: markRead,
    onSuccess: (_, id) => {
      const at = new Date().toISOString();
      patch((items) => items.map((x) => (x.id === id && !x.read_at ? { ...x, read_at: at } : x)));
    },
    onSettled: settle,
  });
  const remove = useMutation({
    mutationFn: deleteNotification,
    onSuccess: (_, id) => patch((items) => items.filter((x) => x.id !== id)),
    onSettled: settle,
  });
  const readAll = useMutation({ mutationFn: markAllRead, onSettled: settle });

  const items = (list.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (item) => filter === 'all' || filter === 'unread' || item.category === filter,
  );

  // Endless scroll: the sentinel under the list loads the next page when it comes into view.
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = list;
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage || isError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '300px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage, items.length]);

  if (list.isError && list.error instanceof ApiError && list.error.status === 401) {
    return (
      <div className="mx-auto max-w-page-narrow p-6">
        <Callout variant="info" title={t('loginRequired')}>
          <Link href={`/login?next=${encodeURIComponent('/notifications')}`} className="underline">
            {t('login')}
          </Link>
        </Callout>
      </div>
    );
  }

  const actionFailed = read.isError || remove.isError || readAll.isError;
  return (
    <div className="mx-auto flex max-w-page-narrow flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-3xl font-bold">{t('title')}</h1>
        <Button type="button" variant="secondary" disabled={readAll.isPending} onClick={() => readAll.mutate()}>
          {t('markAll')}
        </Button>
        <Link href="/account/notifications" className="mt-ease min-h-11 content-center rounded-lg px-2 text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus">
          {t('preferences')}
        </Link>
      </div>
      <div role="group" aria-label={t('filters.label')} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {FILTERS.map((entry) => (
          <FilterChip
            key={entry}
            label={t(`filters.${entry}`)}
            selected={filter === entry}
            onSelectedChange={() => setFilter(entry)}
          />
        ))}
      </div>
      {actionFailed ? <Callout variant="critical" title={t('actionFailed')} /> : null}
      {list.isPending ? <div className="flex flex-col gap-2">
          <Skeleton className="h-20" label={t('loading')} />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div> : null}
      {list.isError ? (
        <Callout variant="critical" title={t('loadError')}>
          <Button type="button" variant="secondary" onClick={() => void list.refetch()}>
            {t('retry')}
          </Button>
        </Callout>
      ) : null}
      {list.isSuccess && items.length === 0 && !hasNextPage ? (
        <EmptyState
          illustration="/illustrations/search.svg"
          title={filter === 'all' ? t('empty.title') : t('empty.filteredTitle')}
          description={filter === 'all' ? t('empty.text') : t('empty.filteredText')}
        />
      ) : null}
      <ul className="flex flex-col gap-2">
        {items.map((item, index) => (
          <Row
            key={item.id}
            index={index}
            item={item}
            busy={read.isPending || remove.isPending}
            onRead={() => read.mutate(item.id)}
            onDelete={() => remove.mutate(item.id)}
          />
        ))}
      </ul>
      {hasNextPage ? (
        <div ref={sentinel} className="flex justify-center py-2">
          <Button type="button" variant="secondary" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {isFetchingNextPage ? t('loading') : t('loadMore')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
