'use client';

import type { ThemePreference } from '@montaro/tokens';
import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@montaro/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { LOCALE_COOKIE, type Locale, routing } from '@/i18n/routing';

import {
  applyTheme,
  currentTheme,
  parseTheme,
  serverTheme,
  subscribeTheme,
  THEME_PREFERENCES,
} from './theme';
import { THEME_ICONS } from './ThemeMenu';

const NATIVE_NAMES: Record<Locale, string> = { ro: 'Română', en: 'English' };

const itemClass = '[&>svg]:text-text-muted data-[highlighted]:[&>svg]:text-text';

/** A thin line between groups of a dropdown menu. */
export function MenuSeparator() {
  return <div role="separator" className="-mx-1.5 my-1.5 h-px bg-border/70" />;
}

/** Theme and language, as two radio groups inside the account menu of the header. */
export function PreferenceItems({ initialTheme }: { initialTheme: ThemePreference }) {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  // The menu content unmounts when the menu closes, so the checked theme is read from the page
  // (where `applyTheme` puts it), not kept in local state that would reset to `initialTheme`.
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () =>
    serverTheme(parseTheme(initialTheme)),
  );

  return (
    <>
      <DropdownMenuLabel>{t('theme.label')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={theme}
        onValueChange={(value) => {
          if (value === 'light' || value === 'dark') applyTheme(value);
        }}
      >
        {THEME_PREFERENCES.map((option) => (
          <DropdownMenuRadioItem key={option} value={option} className={itemClass}>
            {THEME_ICONS[option]}
            {t(`theme.${option}`)}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      <MenuSeparator />
      <DropdownMenuLabel>{t('language.label')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={locale}
        onValueChange={(value) => {
          const next = routing.locales.find((item) => item === value);
          if (!next || next === locale) return;
          document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
          // Same page and query, in the other language.
          const query = Object.fromEntries(new URLSearchParams(window.location.search));
          router.replace({ pathname, query }, { locale: next });
        }}
      >
        {routing.locales.map((option) => (
          <DropdownMenuRadioItem key={option} value={option} lang={option} className={itemClass}>
            <span
              aria-hidden="true"
              className="inline-flex w-4 justify-center text-[10px] font-bold text-text-muted"
            >
              {option.toUpperCase()}
            </span>
            {NATIVE_NAMES[option]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}
