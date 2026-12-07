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

const linkClass = 'flex min-h-11 w-full items-center';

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
      <Link href="/login" className="flex min-h-11 items-center rounded px-3 hover:bg-white/10">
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
        className="flex size-11 items-center justify-center rounded-full bg-white/15 text-sm font-semibold hover:bg-white/25"
      >
        {initials(user.display_name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{user.display_name}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href="/account" className={linkClass}>
            {a('menu.account')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/activities" className={linkClass}>
            {a('menu.activities')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/saved" className={linkClass}>
            {a('menu.saved')}
          </Link>
        </DropdownMenuItem>
        {isAdmin ? (
          <DropdownMenuItem asChild>
            <Link href="/admin" className={linkClass}>
              {a('menu.admin')}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => void signOut()}>{a('menu.logout')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
