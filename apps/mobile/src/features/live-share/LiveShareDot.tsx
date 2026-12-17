import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

import { usePreferences } from '@/providers/preferences';

import { useLiveShare } from './runtime';

/** True while the phone asks for less motion; the dot then stays still. */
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
 * A small dot on the corner of the Safety tab while the live location is shared (#1483): the
 * place of the banner that covered the top of every screen. It pulses, unless the phone asks
 * for less motion.
 */
export function LiveShareDot(): ReactNode {
  const { snapshot } = useLiveShare();
  const { palette } = usePreferences();
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;
  const on = snapshot.status === 'active' || snapshot.status === 'starting';

  useEffect(() => {
    if (!on || reduce) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [on, reduce, pulse]);

  if (!on) return null;
  const color = snapshot.status === 'active' ? palette['mark-green'] : palette.warning;
  return (
    <View pointerEvents="none" style={styles.box} importantForAccessibility="no-hide-descendants">
      {reduce ? null : (
        <Animated.View
          style={[
            styles.ring,
            {
              backgroundColor: color,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
            },
          ]}
        />
      )}
      <View style={[styles.dot, { backgroundColor: color, borderColor: palette.surface }]} />
    </View>
  );
}

/** Whether the live location is being shared (for the tab's spoken label). */
export function useLiveShareOn(): 'active' | 'starting' | null {
  const { snapshot } = useLiveShare();
  return snapshot.status === 'active' || snapshot.status === 'starting' ? snapshot.status : null;
}

const SIZE = 12;

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    top: -2,
    right: 2,
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
  dot: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 2 },
});
