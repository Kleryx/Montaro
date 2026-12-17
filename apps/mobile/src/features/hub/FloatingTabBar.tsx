import type { Tabs } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { TabIcon, type TabIconName } from '@/components/TabIcon';
import { Text } from '@/components/ui/Text';
import { LiveShareDot } from '@/features/live-share';
import { FLOATING_BAR_HEIGHT, withAlpha } from '@/lib/tab-bar-space';
import { usePreferences } from '@/providers/preferences';

type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];
// expo-router's tab view hands the bar an event emitter and a navigate function, not `navigation`.
type TabEmitter = {
  emit(event: { type: string; target: string; canPreventDefault?: boolean }): {
    defaultPrevented?: boolean;
  };
};
type ExtraProps = { emitter: TabEmitter; navigateToTab(key: string): void };

export type FloatingTab = { name: string; icon: TabIconName; menu?: string };

const PAD = 6;
const OVAL = FLOATING_BAR_HEIGHT - PAD * 2;

/**
 * The bottom menu (#1483): a dark rounded capsule that floats over the screen, with a soft light
 * gradient on top. The chosen tab sits in a full oval tinted with the lime accent. It stays dark in
 * both themes, like the web's dark bar (`chrome`).
 */
export function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  tabs,
  menu,
  bottom,
}: Omit<BarProps, 'navigation'> &
  ExtraProps & { tabs: readonly FloatingTab[]; menu: string | null; bottom: number }): ReactNode {
  const { palette } = usePreferences();
  const base = palette.chrome;
  const ink = palette['on-chrome'] ?? '#FFFFFF';
  const accent = palette['chrome-accent'];

  return (
    <View
      style={[
        styles.bar,
        { bottom, backgroundColor: withAlpha(base, 0.94), borderColor: withAlpha(ink, 0.14) },
      ]}
      accessibilityRole="tablist"
    >
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={ink} stopOpacity={0.16} />
            <Stop offset="0.55" stopColor={ink} stopOpacity={0.04} />
            <Stop offset="1" stopColor={ink} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          rx={FLOATING_BAR_HEIGHT / 2}
          fill="url(#sheen)"
        />
      </Svg>
      {state.routes.map((route, index) => {
        const tab = tabs.find((item) => item.name === route.name);
        if (!tab) return null;
        const { options } = descriptors[route.key] ?? { options: {} };
        const focused = state.index === index;
        // While a tab's menu is open, that tab is the chosen one.
        const active = menu ? menu === tab.menu : focused;
        const color = active ? accent : withAlpha(ink, 0.7);
        const label = typeof options.title === 'string' ? options.title : route.name;
        const onPress = (): void => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.item}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.oval,
                  active
                    ? {
                        backgroundColor: withAlpha(accent, 0.16),
                        borderColor: withAlpha(accent, 0.35),
                      }
                    : pressed
                      ? { backgroundColor: withAlpha(ink, 0.08), borderColor: 'transparent' }
                      : null,
                ]}
              >
                <View>
                  <TabIcon name={tab.icon} color={color} />
                  {tab.name === 'safety' ? <LiveShareDot /> : null}
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.label,
                    { color, fontFamily: active ? 'Quicksand_700Bold' : 'Quicksand_600SemiBold' },
                  ]}
                >
                  {label}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    start: 20,
    end: 20,
    height: FLOATING_BAR_HEIGHT,
    padding: PAD,
    flexDirection: 'row',
    borderRadius: FLOATING_BAR_HEIGHT / 2,
    borderWidth: 1,
    elevation: 14,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  item: { flex: 1 },
  oval: {
    flex: 1,
    height: OVAL,
    borderRadius: OVAL / 2,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  label: { fontSize: 11 },
});
