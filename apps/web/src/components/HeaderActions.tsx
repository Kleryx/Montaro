'use client';

import type { ThemePreference } from '@montaro/tokens';

import { MessagesBell } from '@/features/community/messages/MessagesBell';
import { NotificationsBell } from '@/features/notifications/NotificationsBell';
import { UserMenu, useHeaderAccount } from '@/features/auth/UserMenu';
import { SearchIconButton } from '@/features/search/SearchPill';

import { SettingsMenu } from './SettingsMenu';

/**
 * The right side of the header (#1391): the social actions first (search, notifications, messages),
 * a thin separator, then the personal part (settings, account). Every button is 44 px with a 32 px
 * round face and the same gap. Under 640 px the settings (theme, language) move into the account
 * menu of signed-in users; visitors keep the gear, since they have no account menu with them.
 */
export function HeaderActions({
  theme,
}: {
  theme: ThemePreference;
  /** No longer used: the pricing link left the bar and is in the account menu (#1236). */
  pricingLast?: boolean;
}) {
  const account = useHeaderAccount();
  // A visitor has neither notifications nor messages: no empty gaps in the bar.
  const visitor = account.isSuccess && account.data === null;
  // Signed in (or still loading): the gear is hidden on a phone. A visitor, or a failed check, keeps it.
  const gearOnPhone = visitor || account.isError;
  return (
    <div className="flex items-center gap-0.5 sm:gap-1">
      <SearchIconButton />
      {visitor ? null : (
        <>
          <NotificationsBell />
          <MessagesBell />
        </>
      )}
      <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-current opacity-20" />
      <div className={gearOnPhone ? 'contents' : 'hidden sm:contents'}>
        <SettingsMenu theme={theme} />
      </div>
      <UserMenu theme={theme} />
    </div>
  );
}
