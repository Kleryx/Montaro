import type { ThemePreference } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { IconText } from '@/components/ui/StatusIcon';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { locales, type LanguagePreference } from '@/lib/i18n';
import { usePreferences } from '@/providers/preferences';

/** Only light and dark (#1354); the sun theme and following the phone are not offered. */
const THEME_OPTIONS: readonly ThemePreference[] = ['light', 'dark'];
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
      <View accessibilityRole="radiogroup" style={styles.row}>
        {THEME_OPTIONS.map((option) => (
          <Choice
            key={option}
            label={t(`settings.themeOptions.${option}`)}
            selected={preferences.theme === option}
            onPress={() => update({ theme: option })}
          />
        ))}
      </View>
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
  choice: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 10,
  },
});
