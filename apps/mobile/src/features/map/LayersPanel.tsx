import { MAP_LAYER_GROUPS } from '@montaro/map-style';
import { type ReactNode, useEffect } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { TOUCH_MIN } from './TrailSheet';

/** The groups the user can switch; the basemap always stays. */
export const TOGGLEABLE_GROUPS: readonly string[] = MAP_LAYER_GROUPS.filter(
  (group) => group !== 'basemap',
);

/** Every group of the style except the ones the user switched off (extra groups stay on). */
export function enabledGroupsFrom(
  allGroups: readonly string[],
  disabled: readonly string[],
): string[] {
  return allGroups.filter((group) => !disabled.includes(group));
}

export function toggleGroup(disabled: readonly string[], group: string): string[] {
  return disabled.includes(group) ? disabled.filter((g) => g !== group) : [...disabled, group];
}

/** The panel with one switch per layer group of `MAP_LAYER_GROUPS`. */
export function LayersPanel({
  disabled,
  onToggle,
  onClose,
}: {
  disabled: readonly string[];
  onToggle(group: string): void;
  onClose(): void;
}): ReactNode {
  const t = useTranslations('mobile-map');
  const { palette } = usePreferences();
  const { height } = useWindowDimensions();

  // Android's Back closes the panel instead of leaving the app (#1354).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View
      accessibilityLabel={t('layers.title')}
      style={[
        styles.panel,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
          // It fits on the screen and the list scrolls inside (#1354).
          maxHeight: height * 0.62,
        },
      ]}
    >
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
          {t('layers.title')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('layers.close')}
          onPress={onClose}
          style={styles.close}
        >
          <Svg
            width={20}
            height={20}
            viewBox="0 0 24 24"
            fill="none"
            stroke={palette.text}
            strokeWidth={2}
            strokeLinecap="round"
          >
            <Path d="M6 6l12 12M18 6 6 18" />
          </Svg>
        </Pressable>
      </View>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
      {TOGGLEABLE_GROUPS.map((group) => {
        const on = !disabled.includes(group);
        const label = t(`layers.groups.${group}`);
        return (
          <View key={group} style={styles.row}>
            <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
            <Text style={[styles.state, { color: palette['text-muted'] }]}>
              {t(on ? 'layers.on' : 'layers.off')}
            </Text>
            <Switch
              value={on}
              onValueChange={() => onToggle(group)}
              accessibilityLabel={label}
              accessibilityState={{ checked: on }}
              style={styles.switch}
            />
          </View>
        );
      })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 16, paddingTop: 8, paddingHorizontal: 16, overflow: 'hidden' },
  list: { flexGrow: 0 },
  listContent: { paddingBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontSize: 20, fontWeight: '700' },
  close: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH_MIN },
  label: { flex: 1, fontSize: 16 },
  state: { fontSize: 13 },
  switch: { minWidth: TOUCH_MIN, minHeight: TOUCH_MIN },
});
