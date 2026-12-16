import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ThemePreference } from '@montaro/tokens';
import { Appearance } from 'react-native';

import type { LanguagePreference } from './i18n';

const KEY = 'montaro:preferences';

export interface Preferences {
  theme: ThemePreference;
  language: LanguagePreference;
}

export const DEFAULT_PREFERENCES: Preferences = { theme: 'system', language: 'system' };

/**
 * The app offers only the light and the dark theme (#1354). A first start, or an old saved
 * „Sistem” / „Soare”, picks the one the phone uses now; after that the choice stays as set.
 */
const THEMES: readonly string[] = ['light', 'dark'];

function phoneTheme(): ThemePreference {
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}
const LANGUAGES: readonly string[] = ['ro', 'en', 'system'];

export async function loadPreferences(): Promise<Preferences> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES, theme: phoneTheme() };
    const data = JSON.parse(raw) as Partial<Record<keyof Preferences, unknown>>;
    return {
      theme: THEMES.includes(String(data.theme)) ? (data.theme as ThemePreference) : phoneTheme(),
      language: LANGUAGES.includes(String(data.language))
        ? (data.language as LanguagePreference)
        : 'system',
    };
  } catch {
    return { ...DEFAULT_PREFERENCES, theme: phoneTheme() };
  }
}

export async function savePreferences(preferences: Preferences): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(preferences));
}
