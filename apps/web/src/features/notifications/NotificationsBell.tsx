'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
  Toast,
  ToastProvider,
} from '@montaro/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { useHoverMenu } from '@/components/hoverMenu';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import {
  fetchUnread,
  inboxKey,
  listNotifications,
  MENU_SIZE,
  markAllRead,
  markRead,
  menuKey,
  type Notification,
  pick,
  safePath,
  unreadKey,
} from './api';
import { NotificationContent } from './NotificationContent';
import { POLL_MS, useNotificationsStream } from './useNotificationsStream';

const MAX_BADGE = 99;
const MAX_TOASTS = 3;
/** Only these two are worth a pop-up; everything else waits in the bell. */
const TOAST_CATEGORIES = new Set(['achievements', 'messages']);

interface ToastEntry {
  key: string;
  title: string;
  description: string | undefined;
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** The bell of the header: unread badge, the latest ten, "mark all as read" and "see all". */
export function NotificationsBell() {
  const t = useTranslations('notifications');
  const locale = useLocale();
  const client = useQueryClient();
  const menu = useHoverMenu();
  const [stream, setStream] = useState(true);

  // The unread count tells who is signed in: a visitor gets a 401 and no bell at all.
  const unread = useQuery({
    queryKey: unreadKey,
    queryFn: ({ signal }) => fetchUnread(signal),
    refetchInterval: stream ? false : POLL_MS,
    retry: (count, error) => !isUnauthorized(error) && count < 2,
  });
  const signedIn = unread.isSuccess || (unread.isError && !isUnauthorized(unread.error));
  const { live } = useNotificationsStream(unread.isSuccess);
  useEffect(() => setStream(live), [live]);

  const latest = useQuery({
    queryKey: menuKey,
    queryFn: ({ signal }) => listNotifications({ limit: MENU_SIZE }, signal),
    enabled: signedIn,
    refetchInterval: live ? false : POLL_MS,
  });

  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const items = latest.data?.items;
    if (!items) return;
    // `id:created_at`: a grouped row moves forward when a new message joins it.
    const keys = new Map(items.map((item) => [`${item.id}:${item.created_at}`, item]));
    if (seen.current === null) {
      seen.current = new Set(keys.keys()); // what is already there when the page opens is not news
      return;
    }
    const fresh: ToastEntry[] = [];
    for (const [key, item] of keys) {
      if (seen.current.has(key)) continue;
      seen.current.add(key);
      if (item.read_at === null && TOAST_CATEGORIES.has(item.category)) {
        fresh.push({
          key,
          title: pick(item.title, locale) ?? t('unknown'),
          description: pick(item.body, locale) ?? undefined,
        });
      }
    }
    if (fresh.length) setToasts((current) => [...current, ...fresh].slice(-MAX_TOASTS));
  }, [latest.data, locale, t]);

  const refresh = () => {
    void client.invalidateQueries({ queryKey: unreadKey });
    void client.invalidateQueries({ queryKey: menuKey });
    void client.invalidateQueries({ queryKey: inboxKey });
  };
  const readOne = useMutation({ mutationFn: markRead, onSettled: refresh });
  const readAll = useMutation({ mutationFn: markAllRead, onSettled: refresh });

  if (!signedIn) return <span className="size-11" aria-hidden="true" />;

  const count = unread.data?.unread;
  const badge = count === undefined ? null : count > MAX_BADGE ? `${MAX_BADGE}+` : String(count);
  const label =
    count === undefined
      ? t('bell.open')
      : count > 0
        ? t('bell.openUnread', { count })
        : t('bell.open');
  const items = latest.data?.items ?? [];

  return (
    <ToastProvider label={t('toast.region')}>
      <DropdownMenu {...menu.root}>
        <DropdownMenuTrigger
          aria-label={label}
          title={t('title')}
          className="group relative flex size-11 items-center justify-center rounded-full outline-none focus:outline-none focus-visible:outline-none"
          {...menu.trigger}
        >
          <span className="mt-ease flex size-8 items-center justify-center rounded-full bg-tint-strong group-hover:bg-tint group-focus-visible:ring-2 group-focus-visible:ring-current group-data-[state=open]:bg-tint">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" />
              <path d="M10 20a2 2 0 0 0 4 0" />
            </svg>
          </span>
          {badge !== null && count !== undefined && count > 0 ? (
            <span
              key={badge}
              aria-hidden="true"
              className="community-pop absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-critical-strong px-1 text-[11px] font-bold leading-none text-on-critical-strong tabular-nums"
            >
              {badge}
            </span>
          ) : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          {...menu.content}
          align="end"
          className={`w-[min(24rem,calc(100vw-1rem))] ${menu.content.className ?? ''}`}
        >
          <div className="flex items-center gap-2 px-2.5 py-1.5">
            <p className="flex-1 text-sm font-bold">{t('title')}</p>
            <button
              type="button"
              disabled={readAll.isPending || !count}
              onClick={() => readAll.mutate()}
              className="mt-press mt-ease min-h-9 rounded-lg px-2 text-sm font-semibold hover:bg-surface-muted disabled:opacity-50 pointer-coarse:min-h-11"
            >
              {t('markAll')}
            </button>
          </div>
          {readAll.isError || readOne.isError ? (
            <p role="alert" className="px-2.5 pb-1 text-sm font-semibold text-critical-text">
              {t('actionFailed')}
            </p>
          ) : null}
          <div className="max-h-[min(28rem,70vh)] overflow-y-auto">
            {latest.isPending ? (
              <div className="px-2.5 py-3">
                <Skeleton className="h-12" label={t('loading')} />
              </div>
            ) : null}
            {latest.isError ? (
              <div className="flex flex-col items-start gap-1 px-2.5 py-3">
                <p role="alert" className="text-sm font-semibold text-critical-text">
                  {t('loadError')}
                </p>
                <button
                  type="button"
                  onClick={() => void latest.refetch()}
                  className="min-h-9 text-sm font-semibold underline pointer-coarse:min-h-11"
                >
                  {t('retry')}
                </button>
              </div>
            ) : null}
            {latest.isSuccess && items.length === 0 ? (
              <p className="px-2.5 py-4 text-sm text-text-muted">{t('empty.menu')}</p>
            ) : null}
            {items.map((item) => (
              <MenuRow key={item.id} item={item} onOpen={() => item.read_at === null && readOne.mutate(item.id)} />
            ))}
          </div>
          <DropdownMenuItem asChild>
            <Link href="/notifications" className="mt-1 justify-center border-t border-border font-semibold">
              {t('seeAll')}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {toasts.map((entry) => (
        <Toast
          key={entry.key}
          open
          title={entry.title}
          description={entry.description}
          closeLabel={t('toast.close')}
          onOpenChange={(open) => {
            if (!open) setToasts((current) => current.filter((x) => x.key !== entry.key));
          }}
        />
      ))}
    </ToastProvider>
  );
}

function MenuRow({ item, onOpen }: { item: Notification; onOpen: () => void }) {
  const href = safePath(item.url);
  const className = `flex w-full items-start gap-3 rounded-lg py-2 !h-auto ${
    item.read_at === null ? 'bg-surface-muted/60' : ''
  }`;
  return (
    <DropdownMenuItem asChild onSelect={onOpen}>
      {href ? (
        <Link href={href} className={className}>
          <NotificationContent item={item} />
        </Link>
      ) : (
        <div className={className}>
          <NotificationContent item={item} />
        </div>
      )}
    </DropdownMenuItem>
  );
}
