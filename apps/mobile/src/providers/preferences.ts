import type { Palette, ThemeName } from '@montaro/tokens';
import { createContext, useContext } from 'react';

import type { Locale } from '@/lib/i18n';
import { DEFAULT_PREFERENCES, type Preferences } from '@/lib/preferences';
import { paletteFor } from '@/lib/theme';

export interface PreferencesValue {
  preferences: Preferences;
  locale: Locale;
  theme: ThemeName;
  palette: Palette;
  update(patch: Partial<Preferences>): void;
}

export const PreferencesContext = createContext<PreferencesValue>({
  preferences: DEFAULT_PREFERENCES,
  locale: 'en',
  theme: 'light',
  palette: paletteFor('light'),
  update() {},
});

export function usePreferences(): PreferencesValue {
  return useContext(PreferencesContext);
}
