'use client';

import type { ThemePreference } from '@montaro/tokens';

import { NotificationsBell } from '@/features/notifications/NotificationsBell';
import { UserMenu } from '@/features/auth/UserMenu';

/** Notifications and the account menu (with theme and language inside): the right side of the header. */
export function HeaderActions({ theme }: { theme: ThemePreference }) {
  return (
    <div className="flex items-center gap-2">
      <NotificationsBell />
      <UserMenu theme={theme} />
    </div>
  );
}
