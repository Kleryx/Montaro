import { radii } from '@montaro/tokens';
import { type ReactNode, useEffect } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

import { ActivityLinks, SafetyLinks } from './links';

// Dims what is behind the menu, in both themes.
const SCRIM = 'rgba(0,0,0,0.35)';

export type MenuTab = 'activity' | 'safety';

/**
 * The menu a tab opens above the bar, like a dropdown (#1354): Activity and Safety lead to several
 * places, so a tap shows them here instead of opening a page. A tap outside, the same tab again or
 * Android's Back closes it.
 */
export function TabMenu({
  tab,
  bottom,
  onClose,
}: {
  tab: MenuTab;
  bottom: number;
  onClose(): void;
}): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  const { height } = useWindowDimensions();

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View style={[StyleSheet.absoluteFill, { bottom }]} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('hub.close')}
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: SCRIM }]}
      />
      <View
        accessibilityViewIsModal
        style={[
          styles.card,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            maxHeight: height * 0.7,
          },
        ]}
      >
        <ScrollView contentContainerStyle={styles.content} bounces={false}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {t(tab === 'activity' ? 'hub.activityTitle' : 'hub.safetyTitle')}
          </Text>
          {tab === 'activity' ? <ActivityLinks onGo={onClose} /> : <SafetyLinks onGo={onClose} />}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 8,
    borderWidth: 1,
    borderRadius: radii.card,
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  content: { padding: 14, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
});
