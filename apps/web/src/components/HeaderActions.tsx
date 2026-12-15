'use client';

import type { ThemePreference } from '@montaro/tokens';

import { NotificationsBell } from '@/features/notifications/NotificationsBell';
import { UserMenu } from '@/features/auth/UserMenu';
import { SearchIconButton } from '@/features/search/SearchPill';

/**
 * The search magnifier (all widths), the notifications and the account menu (with theme, language
 * and Muntaro Plus inside): the right side of the header.
 */
export function HeaderActions({
  theme,
}: {
  theme: ThemePreference;
  /** No longer used: the pricing link left the bar and is in the account menu (#1236). */
  pricingLast?: boolean;
}) {
  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <SearchIconButton />
      <NotificationsBell />
      <UserMenu theme={theme} />
    </div>
  );
}
