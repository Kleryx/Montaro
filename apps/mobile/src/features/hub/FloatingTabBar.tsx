import type { Tabs } from 'expo-router';
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { TAB_SHAPES, type TabIconName } from '@/components/TabIcon';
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

const PAD = 5;
const OVAL = FLOATING_BAR_HEIGHT - PAD * 2;

/**
 * The bottom menu (#1483): a light rounded capsule (the theme's surface, a little see-through, with
 * a soft gradient) that floats over the screen. The chosen tab sits in a lime oval.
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
  const base = palette.surface;
  const ink = palette.text;
  const muted = palette['text-muted'];
  const accent = palette.accent;
  const [tap, setTap] = useState({ key: '', count: 0 });
  // The tab just tapped is shown as chosen at once, not when its screen is ready: otherwise the
  // previous tab lights up again for a moment (for example when a menu closes) (#1483).
  const focusedKey = state.routes[state.index]?.key;
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    setPending(null);
  }, [focusedKey]);
  useEffect(() => {
    if (!pending) return;
    // If the screen never opens, the bar goes back to the real one.
    const timer = setTimeout(() => setPending(null), 1500);
    return () => clearTimeout(timer);
  }, [pending]);
  const chosenKey = pending ?? focusedKey;
  const onAccent = palette['on-accent'];

  return (
    <View
      style={[
        styles.bar,
        { bottom, backgroundColor: withAlpha(base, 0.95), borderColor: withAlpha(ink, 0.08) },
      ]}
      accessibilityRole="tablist"
    >
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={base} stopOpacity={0.9} />
            <Stop offset="0.6" stopColor={base} stopOpacity={0.2} />
            <Stop offset="1" stopColor={palette['surface-muted']} stopOpacity={0.6} />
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
        const active = menu ? menu === tab.menu : route.key === chosenKey;
        const label = typeof options.title === 'string' ? options.title : route.name;
        const onPress = (): void => {
          // Closing an open menu with its own tab is not a choice: no animation then.
          if (!(tab.menu && menu === tab.menu)) {
            setTap((last) => ({ key: route.key, count: last.count + 1 }));
          }
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (event.defaultPrevented) return;
          if (!focused) {
            setPending(route.key);
            navigateToTab(route.key);
          }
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
                    ? { backgroundColor: accent, borderColor: withAlpha(onAccent, 0.1) }
                    : pressed
                      ? { backgroundColor: withAlpha(ink, 0.08), borderColor: 'transparent' }
                      : null,
                ]}
              >
                <View>
                  <AnimatedTabIcon
                    name={tab.icon}
                    active={active}
                    pulse={tap.key === route.key ? tap.count : 0}
                    accent={onAccent}
                    idle={muted}
                  />
                  {tab.name === 'safety' ? <LiveShareDot /> : null}
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.label,
                    {
                      color: active ? onAccent : muted,
                      fontFamily: active ? 'Quicksand_700Bold' : 'Quicksand_600SemiBold',
                    },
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

const AnimatedPath = Animated.createAnimatedComponent(Path);
// Longer than any of the icons' paths, so one dash covers a whole path and the gap hides it.
const DASH = 72;

/** True while the phone asks for less motion: the icon then changes colour without moving. */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (alive) setReduce(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  return reduce;
}

/**
 * A tab icon that comes alive when its tab is tapped, like the shortcuts on the web's landing
 * page: the line draws itself in the chosen colour over the dim icon and the icon hops once.
 */
function AnimatedTabIcon({
  name,
  active,
  pulse,
  accent,
  idle,
}: {
  name: TabIconName;
  active: boolean;
  /** Grows by one on each tap of this tab: only a tap plays the animation. */
  pulse: number;
  accent: string;
  idle: string;
}): ReactNode {
  const reduce = useReduceMotion();
  const draw = useRef(new Animated.Value(active ? 1 : 0)).current;
  const hop = useRef(new Animated.Value(0)).current;
  const playing = useRef(false);

  // A tap draws the icon and makes it hop. Nothing else animates it, so a tab that becomes the
  // chosen one again (when a menu closes) just shows its colour.
  useEffect(() => {
    if (pulse === 0) return;
    if (reduce) {
      draw.setValue(1);
      return;
    }
    playing.current = true;
    draw.setValue(0);
    hop.setValue(0);
    Animated.timing(draw, {
      toValue: 1,
      duration: 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(() => {
      playing.current = false;
    });
    Animated.sequence([
      Animated.timing(hop, {
        toValue: 1,
        duration: 170,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(hop, { toValue: 0, friction: 4, tension: 120, useNativeDriver: true }),
    ]).start();
  }, [pulse, reduce, draw, hop]);

  useEffect(() => {
    if (active && playing.current) return;
    draw.stopAnimation();
    hop.stopAnimation();
    playing.current = false;
    hop.setValue(0);
    draw.setValue(active ? 1 : 0);
  }, [active, draw, hop]);

  const shapes = TAB_SHAPES[name];
  return (
    <Animated.View
      style={{
        transform: [
          { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) },
          { scale: hop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) },
          { rotate: hop.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-6deg'] }) },
        ],
      }}
    >
      <Svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        accessible={false}
      >
        {shapes.map((shape) => (
          <Path key={`base-${shape.d}`} d={shape.d} stroke={idle} />
        ))}
        {shapes.map((shape) => (
          <AnimatedPath
            key={`draw-${shape.d}`}
            d={shape.d}
            stroke={accent}
            strokeDasharray={[DASH, DASH]}
            strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [DASH, 0] })}
            fill="none"
          />
        ))}
      </Svg>
    </Animated.View>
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
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.16,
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
    gap: 2,
  },
  label: { fontSize: 11 },
});
