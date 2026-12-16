'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@montaro/ui';
import type { ThemePreference } from '@montaro/tokens';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { type ReactNode, useSyncExternalStore } from 'react';

import { useHoverMenu } from '@/components/hoverMenu';
import { MenuSeparator, PreferenceItems } from '@/components/PreferenceItems';
import { avatarSrc, isAvatarId } from '@/features/account/avatars';
import { fetchAccountMe, headerMeKey } from '@/features/account/client';
import type { AccountMe } from '@/features/account/schemas';
import { PlanBadge, PlanRing, useOwnPlanBadge } from '@/features/billing/SupporterBadge';
import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { logout, meQueryKey } from './client';
import { ADMIN_ROLES } from './constants';

async function fetchMeOrNull(signal?: AbortSignal): Promise<AccountMe | null> {
  try {
    return await fetchAccountMe(signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** The signed-in account of the header, shared (same query key) by the account menu and the header layout. */
export function useHeaderAccount() {
  return useQuery({ queryKey: headerMeKey, queryFn: ({ signal }) => fetchMeOrNull(signal) });
}

const NARROW_QUERY = '(max-width: 639.98px)';

function subscribeNarrow(onChange: () => void): () => void {
  const list = window.matchMedia(NARROW_QUERY);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

/** True below 640 px (the `sm` breakpoint), where the settings move into the account menu (#1391). */
function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}

export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '');
  return letters.join('').toUpperCase() || '?';
}

const linkClass = 'flex w-full items-center gap-2.5';
/**
 * Muntaro Plus stands out without looking selected: a dark card with the plus in lime, unlike the
 * lime fill of the current page.
 */
const plusClass = `${linkClass} my-1 bg-chrome font-semibold text-on-chrome shadow-sm ring-1 ring-inset ring-accent/50 data-[highlighted]:!bg-chrome data-[highlighted]:!text-on-chrome hover:!bg-chrome hover:!text-on-chrome data-[highlighted]:ring-accent [&_svg]:!text-accent`;

function MenuIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

const ICONS = {
  account: (
    <MenuIcon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </MenuIcon>
  ),
  plus: (
    <MenuIcon>
      <path d="M12 5v14M5 12h14" />
    </MenuIcon>
  ),
  admin: (
    <MenuIcon>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </MenuIcon>
  ),
  login: (
    <MenuIcon>
      <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4" />
      <path d="M10 8l4 4-4 4" />
      <path d="M14 12H3" />
    </MenuIcon>
  ),
  register: (
    <MenuIcon>
      <circle cx="10" cy="8" r="4" />
      <path d="M2 21a8 8 0 0 1 13.3-6M19 15v6M16 18h6" />
    </MenuIcon>
  ),
  logout: (
    <MenuIcon>
      <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4" />
      <path d="M16 8l4 4-4 4" />
      <path d="M20 12H9" />
    </MenuIcon>
  ),
};

// The button keeps the toolbar's 44 px height, so its menu opens at the same height as the
// toolbar menus; only the round avatar inside is small.
const avatarBase =
  'flex items-center justify-center rounded-full bg-tint-strong group-hover:bg-tint group-data-[state=open]:bg-tint group-focus-visible:ring-2 group-focus-visible:ring-current';
const avatarClass = `size-8 ${avatarBase}`;
// With the plan ring (2 px each side) the whole stays 32 px wide.
const avatarInRingClass = `size-7 ${avatarBase}`;

const triggerClass =
  'group flex size-11 items-center justify-center rounded-full text-xs font-semibold outline-none focus:outline-none focus-visible:outline-none [&_svg]:size-4';

/**
 * Header slot: one round button with the account menu. Visitors get log in and sign up, signed-in
 * users their pages. The theme and the language are in the settings button beside it (#1306).
 */
export function UserMenu({ theme = 'light' }: { theme?: ThemePreference }) {
  const t = useTranslations('common');
  const a = useTranslations('auth');
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useHeaderAccount();
  const narrow = useNarrowScreen();
  const user = query.data;
  const planBadge = useOwnPlanBadge(Boolean(user));
  // With a mouse the menu opens on hover, like the toolbar menus.
  const menu = useHoverMenu();

  if (query.isPending) return <span className="size-11" aria-hidden="true" />;

  if (!user) {
    return (
      <DropdownMenu {...menu.root}>
        <DropdownMenuTrigger
          aria-label={a('menu.openGuest')}
          className={triggerClass}
          {...menu.trigger}
        >
          <span className={avatarClass}>{ICONS.account}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent {...menu.content} align="end" className={`min-w-56 ${menu.content.className ?? ''}`}>
          <DropdownMenuItem asChild>
            <Link href="/login" className={`${linkClass} font-semibold`}>
              {ICONS.login}
              {t('nav.login')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/register" className={linkClass}>
              {ICONS.register}
              {a('login.register')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/pricing" className={plusClass}>
              {ICONS.plus}
              {t('nav.plus')}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const isAdmin = user.roles.some((entry) => ADMIN_ROLES.includes(entry.role));

  async function signOut() {
    try {
      await logout();
    } finally {
      queryClient.setQueryData(meQueryKey, null);
      queryClient.setQueryData(headerMeKey, null);
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      router.replace('/');
    }
  }

  return (
    <DropdownMenu {...menu.root}>
      <DropdownMenuTrigger
        aria-label={a('menu.open', { name: user.display_name })}
        className={triggerClass}
        {...menu.trigger}
      >
        <PlanRing badge={planBadge} srLabel={a('menu.planRing', { plan: planBadge?.label ?? '' })}>
          <span className={planBadge ? avatarInRingClass : avatarClass}>
            {isAvatarId(user.avatar) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarSrc(user.avatar)}
                alt=""
                width={32}
                height={32}
                className="size-full rounded-full"
              />
            ) : (
              initials(user.display_name)
            )}
          </span>
        </PlanRing>
      </DropdownMenuTrigger>
      <DropdownMenuContent {...menu.content} align="end" className={`min-w-56 ${menu.content.className ?? ''}`}>
        <DropdownMenuLabel className="flex items-center gap-2">
          {user.display_name}
          {planBadge ? <PlanBadge badge={planBadge} /> : null}
        </DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href="/account" className={linkClass}>
            {ICONS.account}
            {a('menu.account')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/pricing" className={plusClass}>
            {ICONS.plus}
            {planBadge ? a('menu.manageSubscription') : t('nav.plus')}
          </Link>
        </DropdownMenuItem>
        {isAdmin ? (
          <DropdownMenuItem asChild>
            <Link href="/admin" className={linkClass}>
              {ICONS.admin}
              {a('menu.admin')}
            </Link>
          </DropdownMenuItem>
        ) : null}
        {narrow ? (
          <>
            <MenuSeparator />
            <PreferenceItems initialTheme={theme} />
          </>
        ) : null}
        <MenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()} className="gap-2.5">
          {ICONS.logout}
          {a('menu.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
