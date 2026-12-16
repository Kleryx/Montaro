import { type ReactNode, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { usePreferences } from '@/providers/preferences';

const TRACK_W = 46;
const TRACK_H = 28;
const THUMB = 22;
const PAD = 3;

type SwitchProps = {
  value?: boolean;
  onValueChange?(value: boolean): void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: { checked?: boolean; disabled?: boolean };
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Ignored: the colours are the web's (kept so older callers still compile). */
  trackColor?: unknown;
  thumbColor?: unknown;
  ios_backgroundColor?: unknown;
};

/**
 * The web's switch (packages/ui Switch), drawn instead of Android's native one (#1354): a 46×28
 * track, grey when off and dark (`chrome`) when on, a white thumb that carries a check mark when on.
 * The touch area is at least 48 dp through hitSlop.
 */
export function Switch({
  value = false,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  style,
  testID,
}: SwitchProps): ReactNode {
  const { palette } = usePreferences();
  const progress = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) {
        progress.setValue(value ? 1 : 0);
        return;
      }
      Animated.timing(progress, {
        toValue: value ? 1 : 0,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    });
    return () => {
      cancelled = true;
    };
  }, [value, progress]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [PAD, TRACK_W - THUMB - PAD],
  });
  const backgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [palette['border-strong'], palette.chrome],
  });

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled, ...accessibilityState }}
      disabled={disabled}
      onPress={() => onValueChange?.(!value)}
      hitSlop={10}
      testID={testID}
      style={[styles.hit, style, disabled && styles.disabled]}
    >
      <Animated.View style={[styles.track, { backgroundColor }]}>
        <Animated.View style={[styles.thumb, { transform: [{ translateX }] }]}>
          {value ? (
            <Svg
              width={12}
              height={12}
              viewBox="0 0 24 24"
              fill="none"
              stroke={palette.chrome}
              strokeWidth={3.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <Path d="m5 12 5 5 9-10" />
            </Svg>
          ) : null}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { justifyContent: 'center', alignItems: 'center' },
  track: { width: TRACK_W, height: TRACK_H, borderRadius: TRACK_H / 2, justifyContent: 'center' },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  disabled: { opacity: 0.5 },
});
