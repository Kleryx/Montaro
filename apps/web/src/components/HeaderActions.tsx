'use client';

import type { ThemePreference } from '@montaro/tokens';
import { Suspense } from 'react';

import { NotificationsBell } from '@/features/notifications/NotificationsBell';
import { UserMenu } from '@/features/auth/UserMenu';

import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeMenu } from './ThemeMenu';

/** Language, notifications, theme and account: the right side of the header. */
export function HeaderActions({ theme }: { theme: ThemePreference }) {
  return (
    <div className="flex items-center gap-2">
      <Suspense fallback={null}>
        <LanguageSwitcher />
      </Suspense>
      <NotificationsBell />
      <ThemeMenu initialTheme={theme} />
      <UserMenu />
    </div>
  );
}
