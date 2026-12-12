'use client';

import type { ThemePreference } from '@montaro/tokens';
import { useTranslations } from 'next-intl';

import { NotificationsBell } from '@/features/notifications/NotificationsBell';
import { UserMenu } from '@/features/auth/UserMenu';
import { SearchIconButton } from '@/features/search/SearchPill';
import { Link, usePathname } from '@/i18n/navigation';

import { BoldSafeLabel } from './BoldSafeLabel';

/**
 * The search magnifier (phones and tablets), the pricing link, the notifications and the account menu (with theme and language inside): the
 * right side of the header. The link shows for every visitor, on desktop and on phones.
 */
export function HeaderActions({ theme }: { theme: ThemePreference }) {
  const t = useTranslations('common');
  const pathname = usePathname();
  return (
    <div className="flex items-center gap-1 sm:gap-2">
      {/* From 1280 px the pill in the middle of the bar replaces the magnifier. */}
      <div className="xl:hidden">
        <SearchIconButton />
      </div>
      <Link
        href="/pricing"
        aria-current={pathname === '/pricing' ? 'page' : undefined}
        className="group flex min-h-11 items-center whitespace-nowrap rounded-control px-2 text-[15px] opacity-85 transition-[opacity,color] duration-150 hover:text-[#94F477] hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current/70 aria-[current=page]:opacity-100 lg:px-3"
      >
        <BoldSafeLabel>{t('nav.pricing')}</BoldSafeLabel>
      </Link>
      <NotificationsBell />
      <UserMenu theme={theme} />
    </div>
  );
}
