import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { ApiError } from '@/lib/api';
import { usePreferences } from '@/providers/preferences';

import { formatDistance, formatDuration, formatStart, typeLabel } from './format';
import { useHistory } from './hooks';
import { getActivitiesService } from './runtime';
import { ActionButton, errorText, StateBadge } from './ui';
import type { HistoryItem } from './unify';

function Row({ item, onRetry }: { item: HistoryItem; onRetry(): void }): ReactNode {
  const t = useTranslations('mobile-activities');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const name = item.name === '' ? t('unnamed') : item.name;
  const when = formatStart(item.startedAt, locale);
  const distance = formatDistance(t, item.distanceM, locale);
  const time = formatDuration(t, item.movingTimeS);
  const reason = errorText(t, item);
  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('list.open', { name })}
        accessibilityHint={`${typeLabel(t, item.type)}. ${when}. ${distance}. ${time}. ${t(`state.${item.state}`)}`}
        onPress={() => router.push({ pathname: '/activities/[id]', params: { id: item.key } })}
        style={styles.press}
      >
        <Text style={[styles.name, { color: palette.text }]}>{name}</Text>
        <Text style={{ color: palette['text-muted'] }}>
          {typeLabel(t, item.type)} · {when}
        </Text>
        <Text style={{ color: palette.text }}>
          {t('stats.distance')}: {distance} · {t('stats.movingTime')}: {time}
        </Text>
        <StateBadge state={item.state} />
        {reason ? (
          <Text accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
            {reason}
          </Text>
        ) : null}
      </Pressable>
      {item.state === 'error' ? (
        <View style={styles.actions}>
          <ActionButton
            label={t('actions.retry')}
            hint={t('actions.retryNamed', { name })}
            onPress={onRetry}
            primary
          />
        </View>
      ) : null}
    </View>
  );
}

/** The history: activities of the device and of the server in one list. */
export function ActivitiesList(): ReactNode {
  const t = useTranslations('mobile-activities');
  const { palette } = usePreferences();
  const history = useHistory();
  const service = getActivitiesService();
  const unauthorized = history.error instanceof ApiError && history.error.status === 401;

  const header = (
    <View style={styles.header}>
      <Text style={{ color: palette['text-muted'] }}>{t('intro')}</Text>
      {history.offline ? (
        <IconText glyph="⚠"
          accessibilityRole="alert"
          style={[styles.notice, { backgroundColor: palette.warning, color: palette['on-warning'] }]}
        >
          {t('offline.message')}
        </IconText>
      ) : null}
      {history.error && !history.offline ? (
        <View style={styles.errorBox}>
          <Text accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
            {'✕ '}
            {unauthorized ? t('errors.unauthorized') : t('errors.load')}
          </Text>
          <ActionButton label={t('actions.reload')} onPress={history.reload} />
        </View>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.container}
      data={history.items}
      keyExtractor={(item) => item.key}
      ListHeaderComponent={header}
      renderItem={({ item }) => (
        <Row
          item={item}
          onRetry={() => {
            service.retry(item);
            history.refresh();
          }}
        />
      )}
      ListEmptyComponent={
        <Text style={{ color: palette.text }} accessibilityRole={history.loading ? 'progressbar' : undefined}>
          {history.loading ? t('loading') : t('empty')}
        </Text>
      }
      onEndReached={history.loadMore}
      onEndReachedThreshold={0.5}
      refreshing={history.refreshing}
      onRefresh={history.offline ? undefined : history.reload}
    />
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  header: { gap: 12, marginBottom: 4 },
  notice: { padding: 10, borderRadius: 12, fontWeight: '600' },
  errorBox: { gap: 8, alignItems: 'flex-start' },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  press: { gap: 4, minHeight: 44 },
  name: { fontSize: 18, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 8 },
});
