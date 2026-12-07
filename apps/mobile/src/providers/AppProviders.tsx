import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { getLocales } from 'expo-localization';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { IntlProvider } from 'use-intl';

import { loadMessages, resolveLocale } from '@/lib/i18n';
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
  type Preferences,
} from '@/lib/preferences';
import { DAY_MS, makeQueryClient, persister } from '@/lib/query';
import { paletteFor, resolveTheme } from '@/lib/theme';

import { PreferencesContext } from './preferences';

export function AppProviders({ children }: { children: ReactNode }): ReactNode {
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [queryClient] = useState(makeQueryClient);
  const scheme = useColorScheme();

  useEffect(() => {
    void loadPreferences().then(setPreferences);
  }, []);

  const locale = resolveLocale(
    preferences.language,
    getLocales().map((entry) => entry.languageCode),
  );
  const theme = resolveTheme(preferences.theme, scheme);
  const messages = useMemo(() => loadMessages(locale), [locale]);

  const value = useMemo(
    () => ({
      preferences,
      locale,
      theme,
      palette: paletteFor(theme),
      update(patch: Partial<Preferences>) {
        const next = { ...preferences, ...patch };
        setPreferences(next);
        void savePreferences(next);
      },
    }),
    [preferences, locale, theme],
  );

  return (
    <SafeAreaProvider>
      <PreferencesContext.Provider value={value}>
        <IntlProvider locale={locale} messages={messages} timeZone="Europe/Bucharest">
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{ persister, maxAge: DAY_MS }}
          >
            {children}
          </PersistQueryClientProvider>
        </IntlProvider>
      </PreferencesContext.Provider>
    </SafeAreaProvider>
  );
}
