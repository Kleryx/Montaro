'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@montaro/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { Link, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';

import { fetchMe, logout, meQueryKey } from './client';
import { ADMIN_ROLES } from './constants';
import type { Me } from './schemas';

async function fetchMeOrNull(signal?: AbortSignal): Promise<Me | null> {
  try {
    return await fetchMe(signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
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

const linkClass = 'flex min-h-11 w-full items-center gap-2.5';

function MenuIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="18"
      height="18"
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
  activities: (
    <MenuIcon>
      <path d="M3 17l6-8 4 5 3-4 5 7z" />
    </MenuIcon>
  ),
  saved: (
    <MenuIcon>
      <path d="M6 3h12v18l-6-4-6 4z" />
    </MenuIcon>
  ),
  admin: (
    <MenuIcon>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="m9 12 2 2 4-4" />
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

/** Header slot: "Log in" for anonymous visitors, initials and the account menu otherwise. */
export function UserMenu() {
  const t = useTranslations('common');
  const a = useTranslations('auth');
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: meQueryKey, queryFn: ({ signal }) => fetchMeOrNull(signal) });
  const user = query.data;

  if (query.isPending) return <span className="min-h-11 min-w-11" aria-hidden="true" />;

  if (!user) {
    return (
      <Link href="/login" className="flex min-h-11 items-center rounded-control px-3 font-medium hover:bg-tint">
        {t('nav.login')}
      </Link>
    );
  }

  const isAdmin = user.roles.some((entry) => ADMIN_ROLES.includes(entry.role));

  async function signOut() {
    try {
      await logout();
    } finally {
      queryClient.setQueryData(meQueryKey, null);
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      router.replace('/');
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={a('menu.open', { name: user.display_name })}
        className="flex size-11 items-center justify-center rounded-full bg-tint-strong text-sm font-semibold hover:bg-tint"
      >
        {initials(user.display_name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{user.display_name}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href="/account" className={linkClass}>
            {ICONS.account}
            {a('menu.account')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/activities" className={linkClass}>
            {ICONS.activities}
            {a('menu.activities')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/saved" className={linkClass}>
            {ICONS.saved}
            {a('menu.saved')}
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
        <DropdownMenuItem onSelect={() => void signOut()} className="gap-2.5">
          {ICONS.logout}
          {a('menu.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
