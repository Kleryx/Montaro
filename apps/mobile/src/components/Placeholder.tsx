import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

export type ScreenKey =
  | 'map'
  | 'explore'
  | 'record'
  | 'saved'
  | 'profile'
  | 'trail'
  | 'navigate'
  | 'emergency'
  | 'offline'
  | 'login'
  | 'liveShare'
  | 'activities';

/** Placeholder body of a screen that a later issue builds. */
export function Placeholder({
  screen,
  children,
}: {
  screen: ScreenKey;
  children?: ReactNode;
}): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t(`screens.${screen}`)}
      </Text>
      <Text style={[styles.body, { color: palette['text-muted'] }]}>
        {t('screens.placeholder')}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  body: { fontSize: 16 },
});
