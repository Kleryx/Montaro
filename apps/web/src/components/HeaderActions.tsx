'use client';

import type { ThemePreference } from '@montaro/tokens';

import { MessagesBell } from '@/features/community/messages/MessagesBell';
import { NotificationsBell } from '@/features/notifications/NotificationsBell';
import { UserMenu } from '@/features/auth/UserMenu';
import { SearchIconButton } from '@/features/search/SearchPill';

import { SettingsMenu } from './SettingsMenu';

/**
 * The search magnifier (all widths), the messages (#1375), the notifications, the settings (theme and language, #1306) and
 * the account menu (with Muntaro Plus inside): the right side of the header.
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
      <MessagesBell />
      <NotificationsBell />
      <SettingsMenu theme={theme} />
      <UserMenu theme={theme} />
    </div>
  );
}
