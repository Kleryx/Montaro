import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useTranslations } from 'use-intl';

import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';
import { useTabBarSpace } from '@/lib/tab-bar-space';

import { ActivityLinks } from './links';

/** "Activitatea mea" as a page (deep links); the tab itself opens the same rows as a menu. */
export function ActivityHubScreen(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  const space = useTabBarSpace();
  return (
    <ScrollView contentContainerStyle={[styles.container, { paddingBottom: 16 + space }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('hub.activityTitle')}
      </Text>
      <ActivityLinks />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16 },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
});
