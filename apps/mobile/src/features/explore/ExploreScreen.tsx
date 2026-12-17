import { radii } from '@montaro/tokens';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Text, TextInput } from '@/components/ui/Text';
import { StatusIcon } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';
import { useTabBarSpace } from '@/lib/tab-bar-space';

import { MIN_QUERY_LENGTH, type Suggestion, type TrailSummary } from './api';
import { Chip, FiltersSheet } from './FiltersSheet';
import {
  activeFilterCount,
  DEFAULT_FILTERS,
  type ExploreFilters,
  type Sort,
} from './filters';
import { useNearMe, useSuggestions, useTrailSearch } from './hooks';
import { ResultsMap } from './ResultsMap';
import { Suggestions } from './Suggestions';
import { TOUCH_MIN, TrailCard } from './TrailCard';

type ViewMode = 'list' | 'map';

const MAX_QUERY_LENGTH = 100;

/** The Explore tab: search with suggestions, filters, sorting, list or map of trails. */
export function ExploreScreen(): ReactNode {
  const space = useTabBarSpace();
  const t = useTranslations('mobile-explore');
  const { palette } = usePreferences();
  const router = useRouter();

  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [filters, setFilters] = useState<ExploreFilters>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [view, setView] = useState<ViewMode>('list');
  const [nearMessage, setNearMessage] = useState<string | null>(null);

  const near = useNearMe();
  const suggestions = useSuggestions(text, focused && text.trim() !== q);
  const search = useTrailSearch(q, filters, near.position);

  const submit = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      if (trimmed !== '' && (trimmed.length < MIN_QUERY_LENGTH || trimmed.length > MAX_QUERY_LENGTH)) {
        setInvalid(true);
        return;
      }
      setInvalid(false);
      setText(trimmed);
      setQ(trimmed);
      setFocused(false);
    },
    [],
  );

  const onPick = (item: Suggestion): void => {
    if (item.type === 'trail' && item.slug) {
      setFocused(false);
      router.push(`/trail/${item.slug}`);
    } else if (item.type === 'area') {
      setFilters((current) => ({ ...current, areaId: item.id, areaName: item.name }));
      setText('');
      setQ('');
      setFocused(false);
    } else {
      submit(item.name);
    }
  };

  const onSort = async (sort: Sort): Promise<void> => {
    setNearMessage(null);
    if (sort !== 'distance') {
      setFilters((current) => ({ ...current, sort }));
      return;
    }
    const position = near.position ?? (await near.request());
    if (position) {
      setFilters((current) => ({ ...current, sort }));
    } else {
      // Refused or unavailable: say so and keep the default sort.
      setFilters((current) => ({ ...current, sort: 'relevance' }));
      setNearMessage('failed');
    }
  };

  const onOpenTrail = useCallback((slug: string) => router.push(`/trail/${slug}`), [router]);

  const filterCount = activeFilterCount(filters) + (filters.sort === 'relevance' ? 0 : 1);
  const showSuggestions = focused && suggestions.active && text.trim() !== q;

  const nearText =
    near.state === 'locating'
      ? t('near.locating')
      : nearMessage && near.state === 'unavailable'
        ? t('near.unavailable')
        : nearMessage
          ? t('near.denied')
          : null;

  const live: TrailSummary[] = search.items;
  const fallback = search.stored;
  const offlineItems = live.length > 0 ? live : fallback;
  const items = search.offline ? offlineItems : live;
  const savedBadge = search.offline && live.length === 0 ? t('results.saved') : undefined;

  const failed = search.query.isError && !search.offline;
  const count =
    search.total === null
      ? null
      : t('results.countEstimate', { count: search.total });

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg, paddingTop: 8 }]}>
      <View style={styles.top}>
        <View style={[styles.field, { backgroundColor: palette.surface, borderColor: focused ? palette.brand : palette.border }]}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={palette['text-muted']} strokeWidth={2} strokeLinecap="round">
            <Circle cx={11} cy={11} r={7} />
            <Path d="m20 20-4-4" />
          </Svg>
          <TextInput
            value={text}
            onChangeText={(value) => {
              setText(value);
              setInvalid(false);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={() => submit(text)}
            returnKeyType="search"
            autoCorrect={false}
            maxLength={MAX_QUERY_LENGTH + 20}
            accessibilityLabel={t('search.label')}
            placeholder={t('search.placeholder')}
            placeholderTextColor={palette['text-muted']}
            style={[styles.input, { color: palette.text }]}
          />
          {text !== '' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('search.clear')}
              onPress={() => {
                setText('');
                setQ('');
                setInvalid(false);
              }}
              style={styles.clear}
            >
              <StatusIcon glyph="✕" color={palette.text} size={20} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            filterCount > 0
              ? `${t('filters.open')}, ${t('filters.activeCount', { count: filterCount })}`
              : t('filters.open')
          }
          onPress={() => setFiltersOpen(true)}
          style={[styles.filterButton, { borderColor: palette.border, backgroundColor: palette.surface }]}
        >
          {/* Filters and sorting live in the sheet; the top stays one search row (#1354). */}
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={palette.text} strokeWidth={2} strokeLinecap="round">
            <Path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
            <Circle cx={16} cy={6} r={2} />
            <Circle cx={10} cy={12} r={2} />
            <Circle cx={18} cy={18} r={2} />
          </Svg>
          {filterCount > 0 ? (
            <View style={[styles.badge, { backgroundColor: palette.accent, borderColor: palette.bg }]}>
              <Text style={[styles.badgeLabel, { color: palette['on-accent'] }]}>{filterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {invalid ? (
        <Text accessibilityRole="alert" style={[styles.message, { color: palette['critical-text'] }]}>
          {t('results.invalidQuery')}
        </Text>
      ) : null}

      {showSuggestions ? (
        <View style={styles.suggestions}>
          <Suggestions
            items={suggestions.query.data ?? []}
            loading={suggestions.query.isFetching}
            failed={suggestions.query.isError}
            onPick={onPick}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => submit(text)}
            style={styles.submit}
          >
            <Text style={[styles.submitLabel, { color: palette.text }]}>
              {t('search.submit', { query: text.trim() })}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {filters.areaId ? (
        <View style={styles.areaRow}>
          <Chip
            label={`${t('filters.area.label')}: ${filters.areaName ?? ''}`}
            selected
            onPress={() => setFilters((current) => ({ ...current, areaId: null, areaName: null }))}
          />
        </View>
      ) : null}

      {nearText ? (
        <Text accessibilityRole="alert" style={[styles.message, { color: palette.text }]}>
          {nearText}
        </Text>
      ) : null}

      <View style={styles.viewRow}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('view.label')} style={[styles.segmented, { backgroundColor: palette['surface-muted'] }]}>
          {(['list', 'map'] as const).map((mode) => {
            const on = view === mode;
            return (
              <Pressable
                key={mode}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => setView(mode)}
                style={[styles.segment, on && [styles.segmentOn, { backgroundColor: palette.surface }]]}
              >
                <Text style={[styles.segmentLabel, { color: on ? palette.text : palette['text-muted'], fontWeight: on ? '700' : '500' }]}>
                  {t(`view.${mode}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {count && !search.offline ? (
          <Text style={[styles.count, { color: palette['text-muted'] }]}>{count}</Text>
        ) : null}
      </View>

      {search.offline ? (
        <Text accessibilityRole="alert" style={[styles.offline, { backgroundColor: palette.warning, color: palette['on-warning'] }]}>
          {items.length > 0 ? t('offline.cached') : t('offline.none')}
        </Text>
      ) : null}

      {view === 'map' && !search.offline ? (
        <ResultsMap trails={live} />
      ) : failed ? (
        <View style={styles.center}>
          <Text accessibilityRole="alert" style={[styles.message, { color: palette.text }]}>
            {t('results.error')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void search.query.refetch()}
            style={[styles.retry, { backgroundColor: palette.brand }]}
          >
            <Text style={[styles.retryLabel, { color: palette['on-brand'] }]}>
              {t('results.retry')}
            </Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(trail) => trail.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.list, { paddingBottom: 24 + space }]}
          accessibilityLabel={t('results.label')}
          renderItem={({ item }) => (
            <TrailCard trail={item} badge={savedBadge} onOpen={onOpenTrail} />
          )}
          ListEmptyComponent={
            search.offline ? null : search.query.isPending && search.query.fetchStatus !== 'idle' ? (
              <Text accessibilityRole="progressbar" style={[styles.message, { color: palette['text-muted'] }]}>
                {t('results.loading')}
              </Text>
            ) : search.query.isSuccess ? (
              <Text style={[styles.message, { color: palette['text-muted'] }]}>
                {t('results.empty')}
              </Text>
            ) : null
          }
          ListFooterComponent={
            !search.offline && search.query.hasNextPage ? (
              <Pressable
                accessibilityRole="button"
                disabled={search.query.isFetchingNextPage}
                onPress={() => void search.query.fetchNextPage()}
                style={[styles.retry, { backgroundColor: palette.brand }]}
              >
                <Text style={[styles.retryLabel, { color: palette['on-brand'] }]}>
                  {search.query.isFetchingNextPage ? t('results.loading') : t('results.loadMore')}
                </Text>
              </Pressable>
            ) : null
          }
        />
      )}

      <FiltersSheet
        visible={filtersOpen}
        filters={filters}
        onChange={setFilters}
        onSort={(sort) => void onSort(sort)}
        onClose={() => setFiltersOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, alignItems: 'center' },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: radii.control,
    minHeight: TOUCH_MIN,
    paddingLeft: 14,
    gap: 10,
  },
  input: { flex: 1, fontSize: 16, minHeight: TOUCH_MIN },
  clear: { width: TOUCH_MIN, height: TOUCH_MIN, alignItems: 'center', justifyContent: 'center' },
  clearGlyph: { fontSize: 16 },
  filterButton: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    borderWidth: 1.5,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeLabel: { fontSize: 11, fontWeight: '700' },
  segmented: { flexDirection: 'row', borderRadius: 999, padding: 4, gap: 2 },
  segment: { minHeight: 36, paddingHorizontal: 18, borderRadius: 999, justifyContent: 'center' },
  segmentOn: {
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentLabel: { fontSize: 14 },
  suggestions: { paddingHorizontal: 12, paddingTop: 8, gap: 4 },
  submit: { minHeight: TOUCH_MIN, justifyContent: 'center', paddingHorizontal: 6 },
  submitLabel: { fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  areaRow: { paddingHorizontal: 12, paddingTop: 8, flexDirection: 'row' },
  viewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
  },
  count: { flex: 1, textAlign: 'right', fontSize: 14 },
  message: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 15 },
  offline: { marginHorizontal: 12, marginBottom: 8, padding: 12, borderRadius: 12, fontSize: 15 },
  center: { alignItems: 'center', gap: 12, padding: 16 },
  list: { paddingHorizontal: 12, paddingBottom: 120, gap: 10 },
  retry: {
    minHeight: TOUCH_MIN,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginTop: 8,
  },
  retryLabel: { fontSize: 16, fontWeight: '700' },
});
