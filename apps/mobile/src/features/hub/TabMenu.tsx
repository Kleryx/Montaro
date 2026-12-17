import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useTranslations } from 'use-intl';

import { Text } from '@/components/ui/Text';
import { withAlpha } from '@/lib/tab-bar-space';
import { usePreferences } from '@/providers/preferences';

import { ActivityLinks, SafetyLinks } from './links';

export type MenuTab = 'activity' | 'safety';

// Where each tab sits along the bar (5 equal tabs), so its menu grows out of that tab.
const ORIGIN: Record<MenuTab, string> = { activity: '50% 100%', safety: '70% 100%' };

/**
 * The menu a tab opens above the bar (#1354, #1483): Activity and Safety lead to several places,
 * so a tap shows them here instead of opening a page. The menu grows out of its tab in the bar and
 * shrinks back into it; the screen behind stays as it is. A tap outside, the same tab again or
 * Android's Back closes it.
 */
export function TabMenu({
  tab,
  bottom,
  onClose,
}: {
  tab: MenuTab | null;
  bottom: number;
  onClose(): void;
}): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  const { height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(0)).current;
  // The menu on screen: it stays a moment after `tab` turns null, while it shrinks away.
  const [shown, setShown] = useState<MenuTab | null>(tab);

  useEffect(() => {
    let alive = true;
    if (tab) {
      setShown(tab);
      progress.setValue(0);
      void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
        if (!alive) return;
        if (reduce) progress.setValue(1);
        else
          Animated.spring(progress, {
            toValue: 1,
            friction: 9,
            tension: 90,
            useNativeDriver: true,
          }).start();
      });
    } else {
      Animated.timing(progress, {
        toValue: 0,
        duration: 160,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && alive) setShown(null);
      });
    }
    return () => {
      alive = false;
    };
  }, [tab, progress]);

  useEffect(() => {
    if (!tab) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [tab, onClose]);

  if (!shown) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { bottom }]}
      pointerEvents={tab ? 'box-none' : 'none'}
    >
      {/* Closes the menu on a tap outside it; the screen behind is not dimmed. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('hub.close')}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor: withAlpha(palette.text, 0.08),
            maxHeight: height * 0.7,
            transformOrigin: ORIGIN[shown],
            opacity: progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
            transform: [
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) },
              { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
            ],
          },
        ]}
      >
        <ScrollView contentContainerStyle={styles.content} bounces={false}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {t(shown === 'activity' ? 'hub.activityTitle' : 'hub.safetyTitle')}
          </Text>
          {shown === 'activity' ? <ActivityLinks onGo={onClose} /> : <SafetyLinks onGo={onClose} />}
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    // The same width as the bar, so the menu reads as part of it.
    start: 20,
    end: 20,
    bottom: 8,
    borderWidth: 1,
    borderRadius: 28,
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  content: { padding: 14, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
});
