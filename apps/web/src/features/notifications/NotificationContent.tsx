'use client';

import { ChatIcon, InfoIcon, RouteIcon, StarIcon, WarningIcon } from '@montaro/ui';
import { useFormatter, useLocale, useNow, useTranslations } from 'next-intl';
import type { CSSProperties, ReactNode } from 'react';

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

const CONFETTI = [
  { x: '-26px', y: '-22px', delay: '0ms' },
  { x: '0px', y: '-34px', delay: '60ms' },
  { x: '26px', y: '-22px', delay: '30ms' },
  { x: '-18px', y: '-8px', delay: '90ms' },
  { x: '18px', y: '-10px', delay: '120ms' },
];

/** A few CSS dots that fly up once; hidden when the person asked for less motion. */
function Confetti() {
  return (
    <span aria-hidden="true" className="community-confetti pointer-events-none absolute inset-0">
      {CONFETTI.map((dot, index) => (
        <span
          key={index}
          className={`absolute left-1/2 top-1/2 size-1.5 rounded-full opacity-0 ${
            index % 2 === 0 ? 'bg-accent' : 'bg-brand'
          }`}
          style={
            {
              '--community-x': dot.x,
              '--community-y': dot.y,
              '--community-delay': dot.delay,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

const TONES: Record<Category, string> = {
  achievements: 'bg-accent text-on-accent ring-2 ring-accent/40',
  messages: 'bg-surface-muted text-brand',
  community: 'bg-surface-muted text-brand',
  alerts: 'bg-surface-muted text-critical-text',
  plans: 'bg-surface-muted text-brand',
  system: 'bg-surface-muted text-text',
};

/**
 * The round icon of a notification; achievements get the accent (the badge look), and a new
 * (unread) one a small burst of confetti.
 */
export function NotificationIcon({
  category,
  fresh = false,
}: {
  category: Category;
  fresh?: boolean;
}) {
  return (
    <span className="relative shrink-0">
      <span
        aria-hidden="true"
        data-category={category}
        className={`flex size-10 items-center justify-center rounded-full ${TONES[category]}`}
      >
        {ICONS[category]}
      </span>
      {fresh && category === 'achievements' ? <Confetti /> : null}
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
  const now = useNow({ updateInterval: 60_000 });
  const unread = item.read_at === null;
  const title = pick(item.title, locale);
  const body = pick(item.body, locale);
  return (
    <>
      <NotificationIcon category={item.category} fresh={unread} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="flex items-start gap-2">
          <span className={`min-w-0 flex-1 break-words ${unread ? 'font-bold' : 'font-semibold'}`}>
            {title ?? t('unknown')}
          </span>
          {item.count > 1 ? (
            <span
              className="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold tabular-nums"
              title={t('grouped', { count: item.count })}
            >
              <span aria-hidden="true">×{item.count}</span>
              <span className="sr-only">{t('grouped', { count: item.count })}</span>
            </span>
          ) : null}
        </span>
        {body ? (
          <span className="break-words text-sm font-normal text-text-muted">{body}</span>
        ) : null}
        <time className="text-xs font-normal text-text-muted" dateTime={item.created_at}>
          {format.relativeTime(new Date(item.created_at), now)}
        </time>
      </span>
      {unread ? (
        <span
          className="community-pop mt-2 size-2.5 shrink-0 rounded-full bg-brand"
          role="img"
          aria-label={t('unreadDot')}
        />
      ) : null}
    </>
  );
}
