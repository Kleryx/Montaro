import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { useMe } from '@/features/auth/session';
import { formatSize } from '@/features/offline-regions/estimate';
import { fetchPlanPage, fetchSavedPage } from '@/features/offline-trails/api';
import { createOfflineDeps } from '@/features/offline-trails/runtime';
import { checkTrailUpdates, reattachOffline } from '@/features/offline-trails/service';
import { useOfflineActions, useOfflineItems } from '@/features/offline-trails/useOfflineItems';
import { ScanQrButton } from '@/features/share-offline';
import { ShareOfflineButton } from '@/features/share-offline/ShareOfflineButton';
import { ActionButton, Notice, Section } from '@/features/trail/ui';
import { useIsOffline } from '@/lib/network';
import { usePreferences } from '@/providers/preferences';

import { buildEntries, STATUS_GLYPH, type SavedEntry } from './entries';

function Entry({
  entry,
  onDownload,
  onDelete,
  onOpen,
  offline,
}: {
  entry: SavedEntry;
  onDownload(entry: SavedEntry): void;
  onDelete(entry: SavedEntry): void;
  onOpen(entry: SavedEntry): void;
  offline: boolean;
}): ReactNode {
  const t = useTranslations('mobile-saved');
  const { palette, locale } = usePreferences();
  const item = entry.item;
  const status = item?.status ?? 'none';
  const busy = status === 'queued' || status === 'downloading';
  const retired = entry.retired || item?.meta.retired === true;
  const updateAvailable = status === 'ready' && item?.meta.updateAvailable === true;
  let size = t('size.unknown');
  if (item && typeof item.meta.sizeBytes === 'number' && item.meta.sizeBytes > 0) {
    const formatted = formatSize(item.meta.sizeBytes, locale);
    size = `${formatted.value} ${formatted.unit}`;
  } else if (status === 'none') {
    size = t('size.none');
  }
  const statusText = t(`status.${status}`);
  return (
    <View
      style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
    >
      <Text
        accessibilityRole="button"
        accessibilityHint={entry.kind === 'trail' ? t('open.hint') : undefined}
        onPress={() => onOpen(entry)}
        style={[styles.name, { color: palette.text }]}
      >
        {entry.name}
      </Text>
      {entry.subtitle ? (
        <Text style={{ color: palette['text-muted'] }}>{entry.subtitle}</Text>
      ) : null}
      <IconText
        glyph={STATUS_GLYPH[status]}
        accessibilityLabel={`${t('offline.label')}: ${statusText}`}
        style={{ color: palette.text }}
      >
        {t('offline.label')}: {statusText}
      </IconText>
      <Text style={{ color: palette['text-muted'] }}>{t('size.label', { size })}</Text>
      {retired ? <Notice glyph="⚠">{t('badges.retired')}</Notice> : null}
      {updateAvailable ? <Notice glyph="↻">{t('badges.updateAvailable')}</Notice> : null}
      {item?.status === 'error' && item.meta.error ? (
        <Notice alert>{t(`errors.${item.meta.error}`)}</Notice>
      ) : null}
      <View style={styles.row}>
        {status === 'none' || status === 'error' ? (
          <ActionButton
            label={status === 'error' ? t('actions.retry') : t('actions.download')}
            disabled={offline || retired}
            onPress={() => onDownload(entry)}
          />
        ) : null}
        {updateAvailable ? (
          <ActionButton
            label={t('actions.update')}
            disabled={offline || retired}
            onPress={() => onDownload(entry)}
          />
        ) : null}
        {item && !busy ? (
          <ActionButton label={t('actions.deleteOffline')} onPress={() => onDelete(entry)} />
        ) : null}
        <ShareOfflineButton kind={entry.kind} id={entry.id} />
      </View>
    </View>
  );
}

/** The Saved tab: saved trails and plans with their offline state, size and deletion. */
export function SavedScreen(): ReactNode {
  const t = useTranslations('mobile-saved');
  const router = useRouter();
  const { palette, locale } = usePreferences();
  const offline = useIsOffline();
  const me = useMe();
  const signedIn = !!me.data;
  const items = useOfflineItems();
  const actions = useOfflineActions();
  const [message, setMessage] = useState<string | null>(null);

  const trails = useInfiniteQuery({
    queryKey: ['saved', 'trails'],
    queryFn: ({ pageParam, signal }) => fetchSavedPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    enabled: signedIn && !offline,
    retry: false,
  });
  const plans = useInfiniteQuery({
    queryKey: ['saved', 'plans'],
    queryFn: ({ pageParam, signal }) => fetchPlanPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    enabled: signedIn && !offline,
    retry: false,
  });

  // Once per launch of the screen: listen to downloads that kept running, and (with internet)
  // look for changed or retired trails.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const deps = createOfflineDeps(locale);
    void reattachOffline(deps).catch(() => undefined);
  }, [locale]);
  const checked = useRef(false);
  useEffect(() => {
    if (offline || checked.current) return;
    checked.current = true;
    void checkTrailUpdates(createOfflineDeps(locale)).catch(() => undefined);
  }, [offline, locale]);

  const entries = useMemo(
    () =>
      buildEntries(
        items,
        (trails.data?.pages ?? []).flatMap((page) => page.items),
        (plans.data?.pages ?? []).flatMap((page) => page.items),
      ),
    [items, trails.data, plans.data],
  );
  const trailEntries = entries.filter((entry) => entry.kind === 'trail');
  const planEntries = entries.filter((entry) => entry.kind === 'plan');
  const totalBytes = items.reduce((sum, item) => sum + (item.meta.sizeBytes ?? 0), 0);
  const total = formatSize(totalBytes, locale);
  const loading = (trails.isLoading || plans.isLoading) && entries.length === 0;
  const failed = trails.isError || plans.isError;

  const download = (entry: SavedEntry): void => {
    setMessage(null);
    void actions.download(entry.kind, entry.id, entry.slug).then((code) => {
      if (code) setMessage(code);
    });
  };
  const remove = (entry: SavedEntry): void => {
    Alert.alert(t('deleteConfirm.title', { name: entry.name }), t('deleteConfirm.message'), [
      { text: t('deleteConfirm.cancel'), style: 'cancel' },
      {
        text: t('actions.deleteOffline'),
        style: 'destructive',
        onPress: () => void actions.remove(entry.kind, entry.id),
      },
    ]);
  };
  const open = (entry: SavedEntry): void => {
    if (entry.kind === 'trail' && entry.slug) router.push(`/trail/${entry.slug}`);
  };

  const renderList = (list: readonly SavedEntry[]): ReactNode =>
    list.map((entry) => (
      <Entry
        key={`${entry.kind}:${entry.id}`}
        entry={entry}
        offline={offline}
        onDownload={download}
        onDelete={remove}
        onOpen={open}
      />
    ));

  return (
    <ScrollView
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={styles.content}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('title')}
      </Text>
      {offline ? <Notice glyph="ℹ">{t('offlineMode')}</Notice> : null}
      {!signedIn && !me.isLoading ? (
        <>
          <Notice glyph="ℹ">{t('signedOut')}</Notice>
          <ActionButton label={t('login')} onPress={() => router.push('/login')} />
        </>
      ) : null}
      {loading ? <ActivityIndicator accessibilityLabel={t('loading')} /> : null}
      {failed ? <Notice alert>{t('loadFailed')}</Notice> : null}
      {message ? (
        <View accessibilityLiveRegion="polite">
          <Notice alert>{t(`errors.${message}`)}</Notice>
        </View>
      ) : null}
      <View style={styles.row}>
        <ScanQrButton />
      </View>
      <Text style={{ color: palette.text }}>
        {t('totalSize', { size: `${total.value} ${total.unit}` })}
      </Text>

      <Section title={t('sections.trails')}>
        {trailEntries.length === 0 && !loading ? (
          <Text style={{ color: palette['text-muted'] }}>{t('emptyTrails')}</Text>
        ) : (
          renderList(trailEntries)
        )}
        {trails.hasNextPage ? (
          <ActionButton label={t('loadMore')} onPress={() => void trails.fetchNextPage()} />
        ) : null}
      </Section>
      <Section title={t('sections.plans')}>
        {planEntries.length === 0 && !loading ? (
          <Text style={{ color: palette['text-muted'] }}>{t('emptyPlans')}</Text>
        ) : (
          renderList(planEntries)
        )}
        {plans.hasNextPage ? (
          <ActionButton label={t('loadMore')} onPress={() => void plans.fetchNextPage()} />
        ) : null}
      </Section>
      <Text style={{ color: palette['text-muted'] }}>{t('attribution')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  name: { fontSize: 18, fontWeight: '700', minHeight: 44, textAlignVertical: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
