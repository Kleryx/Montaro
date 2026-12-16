import { type ReactNode, useEffect, useState } from 'react';
import {
  BackHandler,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

import {
  BASEMAPS,
  type Basemap,
  isShown,
  type LayerChoices,
  type LayerToggle,
  PREVIEWS,
} from './layerChoices';
import { MapLegend } from './MapLegend';
import { TOUCH_MIN } from './TrailSheet';

type Tab = 'layers' | 'legend';

/**
 * The layers panel as on the web (`apps/web/src/features/map-layers/LayersPanel.tsx`): two tabs,
 * the base maps as pictures and the switches with a small picture of what they draw, then the
 * legend of the map. The texts are the web's (`map-layers`).
 */
export function LayersPanel({
  choices,
  toggles,
  activeGroups,
  onBasemap,
  onToggle,
  onClose,
}: {
  choices: LayerChoices;
  toggles: readonly LayerToggle[];
  /** The style groups in the map, for the legend of the layers that are on. */
  activeGroups: readonly string[];
  onBasemap(basemap: Basemap): void;
  onToggle(id: string, shown: boolean): void;
  onClose(): void;
}): ReactNode {
  const t = useTranslations('map-layers');
  const { palette } = usePreferences();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('layers');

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
      accessibilityLabel={t('title')}
      style={[
        styles.panel,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
          // It fits on the screen and the content scrolls inside (#1354).
          maxHeight: height * 0.7,
        },
      ]}
    >
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
          {t('title')}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          onPress={onClose}
          style={styles.close}
          hitSlop={4}
        >
          <Svg
            width={18}
            height={18}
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

      <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: palette.border }]}>
        {(['layers', 'legend'] as const).map((value) => {
          const selected = tab === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setTab(value)}
              style={[
                styles.tab,
                selected && { borderBottomColor: palette.accent, borderBottomWidth: 2 },
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: selected ? palette.text : palette['text-muted'] },
                  selected && styles.tabTextSelected,
                ]}
              >
                {t(`tabs.${value}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {tab === 'layers' ? (
          <>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('basemap.label')} style={styles.basemaps}>
              {BASEMAPS.map((value) => {
                const selected = choices.basemap === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={t(`basemap.${value}`)}
                    onPress={() => onBasemap(value)}
                    style={styles.basemap}
                  >
                    <View
                      style={[
                        styles.basemapImage,
                        {
                          borderColor: selected ? palette.accent : palette.border,
                          borderWidth: selected ? 2 : 1,
                        },
                      ]}
                    >
                      <Image source={PREVIEWS[value]} style={styles.fill} resizeMode="cover" />
                      {selected ? (
                        <View style={[styles.check, { backgroundColor: palette.accent }]}>
                          <Svg width={12} height={12} viewBox="0 0 12 12" fill="none">
                            <Path
                              d="M2.5 6.2 5 8.5l4.5-5"
                              stroke={palette['on-accent']}
                              strokeWidth={1.8}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </Svg>
                        </View>
                      ) : null}
                    </View>
                    <Text
                      style={[
                        styles.basemapLabel,
                        { color: selected ? palette.text : palette['text-muted'] },
                        selected && styles.tabTextSelected,
                      ]}
                    >
                      {t(`basemap.${value}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {toggles.map((toggle) => {
              const on = isShown(choices, toggle.id);
              const label = t(`groups.${toggle.id}`);
              const preview = PREVIEWS[toggle.id];
              return (
                <Pressable
                  key={toggle.id}
                  onPress={() => onToggle(toggle.id, !on)}
                  accessibilityRole="switch"
                  accessibilityLabel={label}
                  accessibilityState={{ checked: on }}
                  style={styles.row}
                >
                  <View
                    style={[
                      styles.thumb,
                      { backgroundColor: palette['surface-muted'], borderColor: palette.border },
                    ]}
                  >
                    {preview ? (
                      <Image source={preview} style={styles.fill} resizeMode="cover" />
                    ) : null}
                  </View>
                  <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
                  <Switch
                    value={on}
                    onValueChange={(value) => onToggle(toggle.id, value)}
                    accessibilityLabel={label}
                    accessibilityState={{ checked: on }}
                  />
                </Pressable>
              );
            })}
          </>
        ) : (
          <MapLegend activeGroups={activeGroups} />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: 16, paddingTop: 6, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4 },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  close: { width: TOUCH_MIN, height: TOUCH_MIN, alignItems: 'center', justifyContent: 'center' },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    gap: 4,
  },
  tab: { paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabText: { fontSize: 14 },
  tabTextSelected: { fontWeight: '600' },
  scroll: { flexGrow: 0 },
  scrollContent: { padding: 16, paddingTop: 14, gap: 8 },
  basemaps: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  basemap: { flex: 1, gap: 6, alignItems: 'stretch' },
  basemapImage: { aspectRatio: 4 / 3, borderRadius: 10, overflow: 'hidden' },
  basemapLabel: { fontSize: 13, textAlign: 'center' },
  fill: { width: '100%', height: '100%' },
  check: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH_MIN },
  thumb: { width: 44, height: 44, borderRadius: 8, borderWidth: 1, overflow: 'hidden' },
  label: { flex: 1, fontSize: 15 },
});
