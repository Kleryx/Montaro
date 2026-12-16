import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { ActivityMap } from './ActivityMap';
import { ElevationProfile } from './ElevationProfile';
import {
  formatDistance,
  formatDuration,
  formatMeters,
  formatStart,
  typeLabel,
  visibilityLabel,
} from './format';
import { useActivityDetail, useHistory } from './hooks';
import { getActivitiesService } from './runtime';
import { ActionError, MAX_NAME_LENGTH } from './service';
import { ActionButton, errorText, StateBadge } from './ui';

function Stat({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.stat}>
      <Text style={{ color: palette['text-muted'], fontSize: 13 }}>{label}</Text>
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

/** One activity: map, statistics, altitude profile, rename, delete and "Retry" for errors. */
export function ActivityDetail(): ReactNode {
  const t = useTranslations('mobile-activities');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const history = useHistory();
  const service = getActivitiesService();
  const item =
    history.items.find((entry) => entry.key === id || entry.serverId === id || entry.clientId === id) ??
    null;
  const detail = useActivityDetail(item);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  if (!item) {
    return (
      <View style={[styles.center, { backgroundColor: palette.bg }]}>
        <Stack.Screen options={{ title: t('detail.title') }} />
        <Text
          accessibilityRole={history.loading ? 'progressbar' : 'alert'}
          style={{ color: palette.text }}
        >
          {history.loading ? t('loading') : t('detail.notFound')}
        </Text>
      </View>
    );
  }

  const name = item.name === '' ? t('unnamed') : item.name;
  const reason = errorText(t, item);
  const coordinates =
    detail.server?.geometry.coordinates ?? detail.localTrack?.map((p) => [p.lon, p.lat]) ?? null;
  const elevations = detail.server
    ? detail.server.profile.elevations_m
    : detail.localTrack
      ? detail.localTrack.map((p) => p.ele)
      : null;

  const fail = (error: unknown): void => {
    if (error instanceof ActionError) setProblem(t(`errors.action.${error.code}`));
    else setProblem(t('errors.action.save_failed'));
  };

  const save = (): void => {
    try {
      service.rename(item, draft);
      setProblem(null);
      setEditing(false);
      history.refresh();
    } catch (error) {
      fail(error);
    }
  };

  const confirmDelete = (): void => {
    const body = item.serverId !== null ? t('delete.messageServer') : t('delete.messageLocal');
    Alert.alert(t('delete.title', { name }), body, [
      { text: t('delete.cancel'), style: 'cancel' },
      {
        text: t('actions.delete'),
        style: 'destructive',
        onPress: () => {
          try {
            service.remove(item);
            history.refresh();
            router.back();
          } catch (error) {
            fail(error);
          }
        },
      },
    ]);
  };

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: name }} />
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {name}
      </Text>
      <Text style={{ color: palette['text-muted'] }}>
        {typeLabel(t, item.type)} · {formatStart(item.startedAt, locale)}
      </Text>
      <StateBadge state={item.state} />
      {history.offline && item.state === 'pending' ? (
        <Text style={{ color: palette.text }}>{t('offline.message')}</Text>
      ) : null}
      {reason ? (
        <Text accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {reason}
        </Text>
      ) : null}
      {item.state === 'error' ? (
        <View style={styles.row}>
          <ActionButton
            primary
            label={t('actions.retry')}
            hint={t('actions.retryNamed', { name })}
            onPress={() => {
              service.retry(item);
              history.refresh();
            }}
          />
        </View>
      ) : null}

      <ActivityMap coordinates={coordinates} />
      {detail.serverError && !history.offline ? (
        <Text accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {'✕ '}
          {t('errors.detail')}
        </Text>
      ) : null}

      <Text accessibilityRole="header" style={[styles.section, { color: palette.text }]}>
        {t('detail.stats')}
      </Text>
      <View style={styles.grid}>
        <Stat label={t('stats.distance')} value={formatDistance(t, item.distanceM, locale)} />
        <Stat label={t('stats.movingTime')} value={formatDuration(t, item.movingTimeS)} />
        <Stat label={t('stats.elapsedTime')} value={formatDuration(t, item.elapsedTimeS)} />
        <Stat label={t('stats.ascent')} value={formatMeters(t, item.ascentM, locale)} />
        <Stat label={t('stats.descent')} value={formatMeters(t, item.descentM, locale)} />
        <Stat label={t('stats.maxEle')} value={formatMeters(t, item.maxEleM, locale)} />
        <Stat label={t('visibility.label')} value={visibilityLabel(t, item.visibility)} />
      </View>

      <Text accessibilityRole="header" style={[styles.section, { color: palette.text }]}>
        {t('detail.profile')}
      </Text>
      <ElevationProfile elevations={elevations} />

      <Text accessibilityRole="header" style={[styles.section, { color: palette.text }]}>
        {t('detail.manage')}
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" style={{ color: palette['critical-text'] }}>
          {'✕ '}
          {problem}
        </Text>
      ) : null}
      {editing ? (
        <View style={styles.edit}>
          <TextInput
            accessibilityLabel={t('rename.label')}
            value={draft}
            onChangeText={setDraft}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            style={[
              styles.input,
              { color: palette.text, borderColor: palette['border-strong'], backgroundColor: palette.surface },
            ]}
          />
          <View style={styles.row}>
            <ActionButton primary label={t('actions.save')} onPress={save} />
            <ActionButton
              label={t('actions.cancel')}
              onPress={() => {
                setEditing(false);
                setProblem(null);
              }}
            />
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          <ActionButton
            label={t('actions.rename')}
            onPress={() => {
              setDraft(item.name);
              setProblem(null);
              setEditing(true);
            }}
          />
          <ActionButton danger label={t('actions.delete')} onPress={confirmDelete} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 24, fontWeight: '700' },
  section: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  stat: { minWidth: 140, gap: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  edit: { gap: 8 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
});
