import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ThemePreference } from '@montaro/tokens';

import type { LanguagePreference } from './i18n';

const KEY = 'montaro:preferences';

export interface Preferences {
  theme: ThemePreference;
  language: LanguagePreference;
}

export const DEFAULT_PREFERENCES: Preferences = { theme: 'system', language: 'system' };

const THEMES: readonly string[] = ['light', 'dark', 'sun', 'system'];
const LANGUAGES: readonly string[] = ['ro', 'en', 'system'];

export async function loadPreferences(): Promise<Preferences> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const data = JSON.parse(raw) as Partial<Record<keyof Preferences, unknown>>;
    return {
      theme: THEMES.includes(String(data.theme)) ? (data.theme as ThemePreference) : 'system',
      language: LANGUAGES.includes(String(data.language))
        ? (data.language as LanguagePreference)
        : 'system',
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(preferences: Preferences): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(preferences));
}
