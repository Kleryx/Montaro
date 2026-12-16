import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import {
  ACTIVITIES,
  ASCENT_RANGES,
  DEFAULT_FILTERS,
  LENGTH_RANGES,
  MARKING_COLORS,
  MARKING_SHAPES,
  SORTS,
  toggleIn,
  type ExploreFilters,
  type Sort,
} from './filters';
import { TOUCH_MIN } from './TrailCard';

/** A selectable option; the state is also in the accessibility state, not only in the colour. */
export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress(): void;
}): ReactNode {
  const t = useTranslations('mobile-explore');
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${selected ? t('filters.selected') : t('filters.notSelected')}`}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? palette.brand : palette.surface,
          borderColor: selected ? palette.brand : palette['border-strong'],
        },
      ]}
    >
      {selected ? (
        <IconText glyph="✓" style={[styles.chipLabel, { color: selected ? palette['on-brand'] : palette.text }]}>
          {label}
        </IconText>
      ) : (
        <Text style={[styles.chipLabel, { color: selected ? palette['on-brand'] : palette.text }]}>{label}</Text>
      )}
    </Pressable>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={styles.group} accessibilityRole="none">
      <Text accessibilityRole="header" style={[styles.groupTitle, { color: palette.text }]}>
        {title}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

/** The sheet with the filters: activity, length, ascent, effort, marking, loop, hut and water. */
export function FiltersSheet({
  visible,
  filters,
  onChange,
  onSort,
  onClose,
}: {
  visible: boolean;
  filters: ExploreFilters;
  onChange(next: ExploreFilters): void;
  /** Sorting by distance asks for the location, so the screen handles it. */
  onSort(sort: Sort): void;
  onClose(): void;
}): ReactNode {
  const tSort = useTranslations('mobile-explore.sort');
  const t = useTranslations('mobile-explore');
  const { palette } = usePreferences();
  const insets = useSafeAreaInsets();
  const set = (patch: Partial<ExploreFilters>): void => onChange({ ...filters, ...patch });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: palette.bg, paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {t('filters.title')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              onChange({
                ...DEFAULT_FILTERS,
                areaId: filters.areaId,
                areaName: filters.areaName,
                sort: filters.sort,
              })
            }
            style={styles.textButton}
          >
            <Text style={[styles.textButtonLabel, { color: palette.text }]}>
              {t('filters.reset')}
            </Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Group title={tSort('label')}>
            {SORTS.map((sort) => (
              <Chip
                key={sort}
                label={tSort(sort)}
                selected={filters.sort === sort}
                onPress={() => onSort(sort)}
              />
            ))}
          </Group>
          <Group title={t('filters.activity.label')}>
            {ACTIVITIES.map((activity) => (
              <Chip
                key={activity}
                label={t(`filters.activity.${activity}`)}
                selected={filters.activity === activity}
                onPress={() => set({ activity })}
              />
            ))}
          </Group>
          <Group title={t('filters.length.label')}>
            {LENGTH_RANGES.map((range) => (
              <Chip
                key={range.id}
                label={t(`filters.length.${range.id}`)}
                selected={filters.length === range.id}
                onPress={() => set({ length: filters.length === range.id ? null : range.id })}
              />
            ))}
          </Group>
          <Group title={t('filters.ascent.label')}>
            {ASCENT_RANGES.map((range) => (
              <Chip
                key={range.id}
                label={t(`filters.ascent.${range.id}`)}
                selected={filters.ascent === range.id}
                onPress={() => set({ ascent: filters.ascent === range.id ? null : range.id })}
              />
            ))}
          </Group>
          <Group title={t('filters.effort.label')}>
            {[1, 2, 3, 4].map((effort) => (
              <Chip
                key={effort}
                label={t(`filters.effort.${effort}`)}
                selected={filters.effort.includes(effort)}
                onPress={() => set({ effort: toggleIn(filters.effort, effort) })}
              />
            ))}
          </Group>
          <Group title={t('filters.marking.shapeLabel')}>
            {MARKING_SHAPES.map((shape) => (
              <Chip
                key={shape}
                label={t(`filters.marking.shape.${shape}`)}
                selected={filters.markingShape.includes(shape)}
                onPress={() => set({ markingShape: toggleIn(filters.markingShape, shape) })}
              />
            ))}
          </Group>
          <Group title={t('filters.marking.colorLabel')}>
            {MARKING_COLORS.map((color) => (
              <Chip
                key={color}
                label={t(`filters.marking.color.${color}`)}
                selected={filters.markingColor.includes(color)}
                onPress={() => set({ markingColor: toggleIn(filters.markingColor, color) })}
              />
            ))}
          </Group>
          <Group title={t('filters.loop.label')}>
            <Chip
              label={t('filters.loop.any')}
              selected={filters.loop === null}
              onPress={() => set({ loop: null })}
            />
            <Chip
              label={t('filters.loop.yes')}
              selected={filters.loop === true}
              onPress={() => set({ loop: true })}
            />
            <Chip
              label={t('filters.loop.no')}
              selected={filters.loop === false}
              onPress={() => set({ loop: false })}
            />
          </Group>
          <View style={styles.chips}>
            <Chip
              label={t('filters.hut')}
              selected={filters.hasHut}
              onPress={() => set({ hasHut: !filters.hasHut })}
            />
            <Chip
              label={t('filters.water')}
              selected={filters.hasWater}
              onPress={() => set({ hasWater: !filters.hasWater })}
            />
          </View>
        </ScrollView>
        <View
          style={[
            styles.footer,
            { borderTopColor: palette.border, paddingBottom: insets.bottom + 12 },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={[styles.show, { backgroundColor: palette.brand }]}
          >
            <Text style={[styles.showLabel, { color: palette['on-brand'] }]}>
              {t('filters.show')}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  title: { fontSize: 22, fontWeight: '700' },
  textButton: { minHeight: TOUCH_MIN, minWidth: TOUCH_MIN, justifyContent: 'center' },
  textButtonLabel: { fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' },
  body: { padding: 16, gap: 20 },
  group: { gap: 8 },
  groupTitle: { fontSize: 16, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: { fontSize: 15, fontWeight: '600' },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
  show: {
    minHeight: TOUCH_MIN,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showLabel: { fontSize: 16, fontWeight: '700' },
});
