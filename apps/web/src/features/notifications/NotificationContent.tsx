'use client';

import { ChatIcon, InfoIcon, RouteIcon, StarIcon, WarningIcon } from '@montaro/ui';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { type Category, type Notification, pick } from './api';

function PeopleIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
    </svg>
  );
}

const ICONS: Record<Category, ReactNode> = {
  achievements: <StarIcon size={20} />,
  messages: <ChatIcon size={20} />,
  community: <PeopleIcon />,
  alerts: <WarningIcon />,
  plans: <RouteIcon size={20} />,
  system: <InfoIcon />,
};

/** The round icon of a notification; achievements get the accent (the badge look). */
export function NotificationIcon({ category }: { category: Category }) {
  const accent = category === 'achievements';
  return (
    <span
      aria-hidden="true"
      data-category={category}
      className={`flex size-9 shrink-0 items-center justify-center rounded-full ${
        accent
          ? 'bg-accent text-on-accent ring-2 ring-accent/40'
          : 'bg-surface-muted text-text'
      }`}
    >
      {ICONS[category]}
    </span>
  );
}

/**
 * Icon, title, text, relative time and the group counter of one notification. The wrapper (a link
 * or a button) is up to the caller, so the same look serves the bell menu and the page.
 */
export function NotificationContent({ item }: { item: Notification }) {
  const t = useTranslations('notifications');
  const locale = useLocale();
  const format = useFormatter();
  const unread = item.read_at === null;
  const title = pick(item.title, locale);
  const body = pick(item.body, locale);
  return (
    <>
      <NotificationIcon category={item.category} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="flex items-start gap-2">
          <span className={`min-w-0 flex-1 break-words ${unread ? 'font-bold' : 'font-semibold'}`}>
            {title ?? t('unknown')}
          </span>
          {item.count > 1 ? (
            <span
              className="shrink-0 rounded-full bg-surface-muted px-2 text-xs font-semibold tabular-nums"
              title={t('grouped', { count: item.count })}
            >
              <span aria-hidden="true">×{item.count}</span>
              <span className="sr-only">{t('grouped', { count: item.count })}</span>
            </span>
          ) : null}
        </span>
        {body ? <span className="break-words text-sm font-normal text-text-muted">{body}</span> : null}
        <time className="text-xs font-normal text-text-muted" dateTime={item.created_at}>
          {format.relativeTime(new Date(item.created_at))}
        </time>
      </span>
      {unread ? (
        <span className="mt-2 size-2.5 shrink-0 rounded-full bg-brand" role="img" aria-label={t('unreadDot')} />
      ) : null}
    </>
  );
}
