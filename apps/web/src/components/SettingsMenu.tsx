'use client';

import type { ThemePreference } from '@montaro/tokens';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import { useHoverMenu } from './hoverMenu';
import { PreferenceItems } from './PreferenceItems';

/**
 * Header slot (#1306): a round settings button (a gear) with the theme and the language, apart from
 * the account menu. Same size and look as the account button next to it.
 */
export function SettingsMenu({ theme }: { theme: ThemePreference }) {
  const t = useTranslations('common');
  // With a mouse the menu opens on hover, like the toolbar menus.
  const menu = useHoverMenu();
  return (
    <DropdownMenu {...menu.root}>
      <DropdownMenuTrigger
        aria-label={t('settings.open')}
        title={t('settings.title')}
        className="group flex size-11 items-center justify-center rounded-full outline-none focus:outline-none focus-visible:outline-none"
        {...menu.trigger}
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-tint-strong group-hover:bg-tint group-focus-visible:ring-2 group-focus-visible:ring-current group-data-[state=open]:bg-tint">
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="transition-transform duration-300 motion-safe:group-data-[state=open]:rotate-45"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        {...menu.content}
        align="end"
        className={`min-w-56 ${menu.content.className ?? ''}`}
      >
        <PreferenceItems initialTheme={theme} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
