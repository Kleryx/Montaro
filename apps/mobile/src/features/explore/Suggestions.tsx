import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import type { Suggestion } from './api';
import { suggestionTrailLine } from './format';
import { TOUCH_MIN } from './TrailCard';

/** The list under the search field: trails, places and areas that match the text. */
export function Suggestions({
  items,
  loading,
  failed,
  onPick,
}: {
  items: readonly Suggestion[];
  loading: boolean;
  failed: boolean;
  onPick(item: Suggestion): void;
}): ReactNode {
  const t = useTranslations('mobile-explore');
  const { palette, locale } = usePreferences();

  const detail = (item: Suggestion): string | null => {
    if (item.type === 'trail') return suggestionTrailLine(t, item, locale);
    const key =
      item.type === 'area' ? `search.areaKinds.${item.category}` : `search.poiCategories.${item.category}`;
    const kind = item.category && t.has(key) ? t(key) : null;
    return [kind, item.subtitle].filter((part): part is string => Boolean(part)).join(' · ') || null;
  };

  return (
    <View
      accessibilityLabel={t('search.suggestions')}
      style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      {failed ? (
        <Text accessibilityRole="alert" style={[styles.note, { color: palette['critical-text'] }]}>
          {t('search.suggestionsError')}
        </Text>
      ) : items.length === 0 ? (
        <Text style={[styles.note, { color: palette['text-muted'] }]}>
          {loading ? t('results.loading') : t('search.noSuggestions')}
        </Text>
      ) : (
        items.map((item) => {
          const line = detail(item);
          const type = t(`search.types.${item.type}`);
          return (
            <Pressable
              key={`${item.type}:${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${type}: ${item.name}${line ? `. ${line}` : ''}`}
              onPress={() => onPick(item)}
              style={styles.row}
            >
              <View style={styles.texts}>
                <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                {line ? (
                  <Text style={[styles.line, { color: palette['text-muted'] }]} numberOfLines={1}>
                    {line}
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.type, { color: palette['text-muted'] }]}>{type}</Text>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  note: { padding: 14, fontSize: 15 },
  row: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  texts: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  line: { fontSize: 14 },
  type: { fontSize: 13 },
});
