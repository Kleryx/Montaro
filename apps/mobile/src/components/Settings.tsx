import type { ThemePreference } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { IconText } from '@/components/ui/StatusIcon';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { moonIcon, sunIcon } from '@/features/hub/icons';
import { locales, type LanguagePreference } from '@/lib/i18n';
import { usePreferences } from '@/providers/preferences';

/** Only light and dark, as on the web (#1354); the sun theme and following the phone are not offered. */
const THEME_OPTIONS: readonly ThemePreference[] = ['light', 'dark'];
/** The web's theme icons (`THEME_ICONS`): a sun and a moon (#1483). */
const THEME_ICONS: Partial<Record<ThemePreference, (color: string) => ReactNode>> = {
  light: sunIcon,
  dark: moonIcon,
};

/** The theme as a two-part switch with the web's icons; the chosen part is lime. */
export function ThemeSwitch(): ReactNode {
  const t = useTranslations('mobile-common');
  const { preferences, update, palette } = usePreferences();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('settings.theme')}
      style={[styles.switch, { backgroundColor: palette['surface-muted'], borderColor: palette.border }]}
    >
      {THEME_OPTIONS.map((option) => {
        const selected = preferences.theme === option;
        const color = selected ? palette['on-accent'] : palette.text;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => update({ theme: option })}
            style={[styles.segment, selected && { backgroundColor: palette.accent }]}
          >
            {THEME_ICONS[option]?.(color)}
            <Text style={{ color, fontWeight: selected ? '700' : '600', fontSize: 15 }}>
              {t(`settings.themeOptions.${option}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const LANGUAGE_OPTIONS: readonly LanguagePreference[] = ['system', ...locales];

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress(): void;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.choice,
        {
          borderColor: selected ? palette.brand : palette.border,
          backgroundColor: selected ? palette['surface-muted'] : palette.surface,
        },
      ]}
    >
      {selected ? (
        <IconText glyph="✓" style={{ color: palette.text, fontWeight: '700' }}>
          {label}
        </IconText>
      ) : (
        <Text style={{ color: palette.text }}>{label}</Text>
      )}
    </Pressable>
  );
}

/** Theme and language pickers; both choices are saved on the device. */
export function Settings(): ReactNode {
  const t = useTranslations('mobile-common');
  const { preferences, update, palette } = usePreferences();
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {t('settings.theme')}
      </Text>
      <ThemeSwitch />
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>
        {t('settings.language')}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.row}>
        {LANGUAGE_OPTIONS.map((option) => (
          <Choice
            key={option}
            label={t(`settings.languageOptions.${option}`)}
            selected={preferences.language === option}
            onPress={() => update({ language: option })}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8, marginTop: 16 },
  heading: { fontSize: 18, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switch: { flexDirection: 'row', borderWidth: 1, borderRadius: 24, padding: 4, gap: 4, alignSelf: 'flex-start' },
  segment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  choice: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 10,
  },
});
