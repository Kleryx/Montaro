import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { radii } from '@montaro/tokens';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { Switch } from '@/components/ui/Switch';
import { MarkingPlate } from '@/features/map/MarkingBadge';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import {
  ACTIVITIES,
  ASCENT_STOPS_M,
  activeFilterCount,
  DEFAULT_FILTERS,
  DURATION_STOPS_S,
  LENGTH_STOPS_M,
  MARKING_COLORS,
  MARKING_SHAPES,
  SORTS,
  toggleIn,
  type Activity,
  type ExploreFilters,
  type Sort,
} from './filters';
import { RangeSlider } from './RangeSlider';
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

type IconName =
  | 'sort'
  | 'activity'
  | 'length'
  | 'duration'
  | 'ascent'
  | 'effort'
  | 'marking'
  | 'loop'
  | 'hut'
  | 'water';

/** The icons of the web's filters (SectionIcons, FamilyDogFilters), drawn with lines. */
const ICONS: Record<IconName, ReactNode> = {
  sort: <Path d="M8 5v14M4.5 15.5L8 19l3.5-3.5M16 19V5M12.5 8.5L16 5l3.5 3.5" />,
  activity: (
    <>
      <Circle cx="13" cy="4.5" r="1.8" />
      <Path d="M9 21l2.5-6-2-3 3-3.5 3 3 3 .5M12.5 8.5L9 11l-2 3.5" />
    </>
  ),
  length: <Path d="M3 9h18v6H3zM7 9v3M11 9v3M15 9v3M19 9v2" />,
  duration: (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 7.5V12l3 2" />
    </>
  ),
  ascent: (
    <>
      <Path d="M3 20l6-10 4 6 2-3 6 7z" />
      <Path d="M17 4v5M14.8 6.2L17 4l2.2 2.2" />
    </>
  ),
  effort: (
    <>
      <Path d="M4 17a8 8 0 1116 0" />
      <Path d="M12 17l4-5" />
      <Path d="M12 6.5V8M6.2 9.2l1.1 1.1M17.8 9.2l-1.1 1.1" />
    </>
  ),
  marking: (
    <>
      <Rect x="6" y="3" width="12" height="18" rx="1.5" />
      <Path d="M6 10h12v4H6z" />
    </>
  ),
  loop: (
    <>
      <Path d="M20 12a8 8 0 1 1-2.5-5.8" />
      <Path d="M20 4v4.5h-4.5" />
    </>
  ),
  hut: (
    <>
      <Path d="M3 11.5 12 4l9 7.5" />
      <Path d="M5.5 10v10h13V10" />
      <Path d="M10 20v-5h4v5" />
    </>
  ),
  water: <Path d="M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5Z" />,
};

const ACTIVITY_ICONS: Record<Activity, ReactNode> = {
  hiking: (
    <>
      <Circle cx="13" cy="4.5" r="1.8" />
      <Path d="m10 21 2-6-3-3 2-5 3 3 3 1M12 15l3 2v4M8 12l-2 4" />
    </>
  ),
  mtb: (
    <>
      <Circle cx="5.5" cy="16" r="3.5" />
      <Circle cx="18.5" cy="16" r="3.5" />
      <Path d="M5.5 16 9 8h5l4.5 8M9 8 12 16M14 8l-1-3h-2" />
    </>
  ),
  bicycle: (
    <>
      <Circle cx="5.5" cy="16" r="3.5" />
      <Circle cx="18.5" cy="16" r="3.5" />
      <Path d="M5.5 16 10 9h6l2.5 7M10 9l2.5 7H5.5M16 9l-1-3h2" />
    </>
  ),
  running: (
    <>
      <Circle cx="14" cy="4.5" r="1.8" />
      <Path d="m6 20 4-5 3 1 1 4M10 15l1-5 4 2 3-2M11 10 8 11" />
    </>
  ),
  ski_touring: (
    <>
      <Circle cx="15" cy="4.5" r="1.8" />
      <Path d="m3 19 18-4M8 12l4-3 4 3-2 3M12 9l-1-2" />
    </>
  ),
  snowshoe: (
    <>
      <Path d="M12 3c3.5 0 5 4 5 9s-1.5 9-5 9-5-4-5-9 1.5-9 5-9Z" />
      <Path d="M12 7v14M8.5 11h7M8.5 17h7" />
    </>
  ),
  via_ferrata: (
    <>
      <Path d="M4 21 11 5l3 5 2-3 4 14z" />
      <Path d="M11 9v3M13 13v3" />
    </>
  ),
};

function LineIcon({ children, color, size = 18 }: { children: ReactNode; color: string; size?: number }): ReactNode {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </Svg>
  );
}

/** The web's effort colours: green, ochre, orange, red. */
const EFFORT_COLORS: Record<number, string> = {
  1: '#2E7D32',
  2: '#C99700',
  3: '#BF4A00',
  4: '#B3261E',
};

/** Four rising bars; the ones above the level are faint. */
function LevelSteps({ level, color }: { level: number; color: string }): ReactNode {
  return (
    <View style={styles.steps}>
      {[0, 1, 2, 3].map((index) => (
        <View
          key={index}
          style={[
            styles.stepBar,
            { height: 6 + index * 3, backgroundColor: color, opacity: index < level ? 1 : 0.25 },
          ]}
        />
      ))}
    </View>
  );
}

/** One filter with its icon in front, like on the web; a line under each. */
function Filter({ icon, children }: { icon: IconName; children: ReactNode }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={[styles.filter, { borderBottomColor: palette.border }]}>
      <View style={[styles.filterIcon, { backgroundColor: palette['surface-muted'] }]}>
        <LineIcon color={palette.brand}>{ICONS[icon]}</LineIcon>
      </View>
      <View style={styles.filterBody}>{children}</View>
    </View>
  );
}

function Label({ children }: { children: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <Text accessibilityRole="header" style={[styles.label, { color: palette.text }]}>
      {children}
    </Text>
  );
}

/** A chip with a picture in front (effort steps, marking symbol); selected = thick brand outline. */
function PictureChip({
  label,
  selected,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  onPress(): void;
  children: ReactNode;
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
        styles.pictureChip,
        selected
          ? { borderWidth: 2, borderColor: palette.brand, backgroundColor: palette['surface-muted'] }
          : { borderWidth: 1, borderColor: palette['border-strong'], backgroundColor: palette.surface },
      ]}
    >
      {children}
      <Text style={[styles.chipLabel, { color: palette.text, fontWeight: selected ? '700' : '500' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const MARKING_GREY = '#6B7A70';
const MARKING_COLOR_FILL: Record<string, string> = { red: '#D7263D', blue: '#1E5BB8', yellow: '#E8B400' };

function hoursText(seconds: number): string {
  const hours = seconds / 3600;
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
}

/** The sheet with the filters, in the style of the web's filters panel (#1354). */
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
  const count = activeFilterCount(filters);

  const lastLength = LENGTH_STOPS_M[LENGTH_STOPS_M.length - 1] ?? 0;
  const lastAscent = ASCENT_STOPS_M[ASCENT_STOPS_M.length - 1] ?? 0;
  const lastDuration = DURATION_STOPS_S[DURATION_STOPS_S.length - 1] ?? 0;
  const km = (m: number, openEnd: boolean): string =>
    `${(m / 1000).toLocaleString()}${openEnd ? '+' : ''} km`;
  const meters = (m: number, openEnd: boolean): string => `${m}${openEnd ? '+' : ''} m`;
  const hours = (s: number, openEnd: boolean): string =>
    t('filters.duration.hours', { value: `${hoursText(s)}${openEnd ? '+' : ''}` });

  const reset = (): void =>
    onChange({ ...DEFAULT_FILTERS, areaId: filters.areaId, areaName: filters.areaName, sort: filters.sort });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: palette.bg, paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {t('filters.title')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('filters.close')}
            onPress={onClose}
            hitSlop={8}
            style={styles.close}
          >
            <LineIcon color={palette.text} size={24}>
              <Path d="M6 6l12 12M18 6 6 18" />
            </LineIcon>
          </Pressable>
        </View>
        <Text accessibilityRole="text" style={[styles.status, { color: palette['text-muted'] }]}>
          {count === 0 ? t('filters.noneActive') : t('filters.activeCount', { count })}
        </Text>
        <ScrollView contentContainerStyle={styles.body}>
          <Filter icon="sort">
            <Label>{tSort('label')}</Label>
            <View style={styles.chips}>
              {SORTS.map((sort) => (
                <Chip
                  key={sort}
                  label={tSort(sort)}
                  selected={filters.sort === sort}
                  onPress={() => onSort(sort)}
                />
              ))}
            </View>
          </Filter>
          <Filter icon="activity">
            <Label>{t('filters.activity.label')}</Label>
            <View style={styles.grid}>
              {ACTIVITIES.map((activity) => {
                const selected = filters.activity === activity;
                const fg = selected ? palette['on-brand'] : palette.text;
                return (
                  <Pressable
                    key={activity}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => set({ activity })}
                    style={[
                      styles.activity,
                      selected
                        ? { backgroundColor: palette.brand, borderColor: palette.brand }
                        : { backgroundColor: palette.surface, borderColor: palette['border-strong'] },
                    ]}
                  >
                    <LineIcon color={fg} size={20}>
                      {ACTIVITY_ICONS[activity]}
                    </LineIcon>
                    <Text
                      numberOfLines={2}
                      style={[styles.activityLabel, { color: fg, fontWeight: selected ? '700' : '500' }]}
                    >
                      {t(`filters.activity.${activity}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Filter>
          <Filter icon="length">
            <RangeSlider
              label={t('filters.length.label')}
              stops={LENGTH_STOPS_M}
              value={[filters.lengthMin ?? 0, filters.lengthMax ?? lastLength]}
              formatValue={km}
              onCommit={([low = 0, high = lastLength]) =>
                set({ lengthMin: low > 0 ? low : null, lengthMax: high < lastLength ? high : null })
              }
            />
          </Filter>
          <Filter icon="duration">
            <RangeSlider
              label={t('filters.duration.label')}
              stops={DURATION_STOPS_S}
              value={[filters.durationMax ?? lastDuration]}
              formatValue={hours}
              onCommit={([value = lastDuration]) =>
                set({ durationMax: value < lastDuration ? Math.round(value) : null })
              }
            />
          </Filter>
          <Filter icon="ascent">
            <RangeSlider
              label={t('filters.ascent.label')}
              stops={ASCENT_STOPS_M}
              value={[filters.ascentMax ?? lastAscent]}
              formatValue={meters}
              onCommit={([value = lastAscent]) =>
                set({ ascentMax: value < lastAscent ? value : null })
              }
            />
          </Filter>
          <Filter icon="effort">
            <Label>{t('filters.effort.label')}</Label>
            <View style={styles.chips}>
              {[1, 2, 3, 4].map((effort) => (
                <PictureChip
                  key={effort}
                  label={t(`filters.effort.${effort}`)}
                  selected={filters.effort.includes(effort)}
                  onPress={() => set({ effort: toggleIn(filters.effort, effort) })}
                >
                  <LevelSteps level={effort} color={EFFORT_COLORS[effort] ?? palette.text} />
                </PictureChip>
              ))}
            </View>
          </Filter>
          <Filter icon="marking">
            <Label>{t('filters.marking.shapeLabel')}</Label>
            <View style={styles.chips}>
              {MARKING_SHAPES.map((shape) => (
                <PictureChip
                  key={shape}
                  label={t(`filters.marking.shape.${shape}`)}
                  selected={filters.markingShape.includes(shape)}
                  onPress={() => set({ markingShape: toggleIn(filters.markingShape, shape) })}
                >
                  <MarkingPlate shape={shape} fill={MARKING_GREY} size={22} />
                </PictureChip>
              ))}
            </View>
            <Label>{t('filters.marking.colorLabel')}</Label>
            <View style={styles.chips}>
              {MARKING_COLORS.map((color) => (
                <PictureChip
                  key={color}
                  label={t(`filters.marking.color.${color}`)}
                  selected={filters.markingColor.includes(color)}
                  onPress={() => set({ markingColor: toggleIn(filters.markingColor, color) })}
                >
                  <MarkingPlate shape="color" fill={MARKING_COLOR_FILL[color] ?? MARKING_GREY} size={22} />
                </PictureChip>
              ))}
            </View>
          </Filter>
          <Filter icon="loop">
            <Label>{t('filters.loop.label')}</Label>
            <View style={[styles.segmented, { backgroundColor: palette['surface-muted'] }]}>
              {(
                [
                  [null, t('filters.loop.any')],
                  [true, t('filters.loop.yes')],
                  [false, t('filters.loop.no')],
                ] as const
              ).map(([value, label]) => {
                const on = filters.loop === value;
                return (
                  <Pressable
                    key={String(value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => set({ loop: value })}
                    style={[styles.segment, on ? [styles.segmentOn, { backgroundColor: palette.surface }] : null]}
                  >
                    <Text style={[styles.segmentLabel, { color: palette.text, fontWeight: on ? '700' : '500' }]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Filter>
          <Filter icon="hut">
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: palette.text }]}>{t('filters.hut')}</Text>
              <Switch
                accessibilityLabel={t('filters.hut')}
                value={filters.hasHut}
                onValueChange={(hasHut) => set({ hasHut })}
              />
            </View>
          </Filter>
          <Filter icon="water">
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: palette.text }]}>{t('filters.water')}</Text>
              <Switch
                accessibilityLabel={t('filters.water')}
                value={filters.hasWater}
                onValueChange={(hasWater) => set({ hasWater })}
              />
            </View>
          </Filter>
        </ScrollView>
        <View
          style={[
            styles.footer,
            { borderTopColor: palette.border, backgroundColor: palette.bg, paddingBottom: insets.bottom + 12 },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: count === 0 }}
            disabled={count === 0}
            onPress={reset}
            style={[styles.reset, { borderColor: palette['border-strong'], opacity: count === 0 ? 0.45 : 1 }]}
          >
            <Text style={[styles.resetLabel, { color: palette.text }]}>{t('filters.reset')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.show,
              { backgroundColor: palette.accent, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.showLabel, { color: palette['on-accent'] }]}>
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
  close: { minHeight: TOUCH_MIN, minWidth: TOUCH_MIN, alignItems: 'center', justifyContent: 'center' },
  status: { fontSize: 14, fontWeight: '500', paddingHorizontal: 16, paddingBottom: 4 },
  body: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 14 },
  filter: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderBottomWidth: 1, paddingBottom: 14 },
  filterIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -3,
  },
  filterBody: { flex: 1, minWidth: 0, gap: 10 },
  label: { fontSize: 15, fontWeight: '600' },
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  activity: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: radii.control,
  },
  activityLabel: { flex: 1, fontSize: 14, lineHeight: 17 },
  pictureChip: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 24,
  },
  steps: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 15 },
  stepBar: { width: 3, borderRadius: 1 },
  segmented: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  segment: { flex: 1, minHeight: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segmentOn: {
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  segmentLabel: { fontSize: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 30 },
  switchLabel: { flex: 1, fontSize: 15, fontWeight: '500' },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
  reset: {
    minHeight: 52,
    paddingHorizontal: 18,
    borderWidth: 1.5,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetLabel: { fontSize: 16, fontWeight: '600' },
  show: {
    flex: 1,
    minHeight: 52,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showLabel: { fontSize: 16, fontWeight: '700' },
});
