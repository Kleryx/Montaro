import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslations } from 'use-intl';

import {
  Badge,
  Card,
  CardTitle,
  Chip,
  ChipRow,
  Empty,
  ErrorView,
  Intro,
  kitStyles,
  Loading,
  Muted,
  PrimaryButton,
  RequireLogin,
  Screen,
  SecondaryButton,
  Stat,
} from '@/components/kit';
import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

import {
  type AppNotification,
  favoriteIdsKey,
  fetchFavoriteIds,
  fetchFavoritePlaces,
  fetchGearList,
  fetchGearLists,
  fetchNotifications,
  fetchSavedTrails,
  fetchStats,
  type GearItem,
  readAllNotifications,
  readNotification,
  setFavorite,
  STAT_PERIODS,
  type StatBucket,
  type StatPeriod,
  updateGearList,
} from './api';
import { formatAgo, formatDate, formatDuration, formatKm, formatMeters, formatWeight, pick } from './format';

// ── Notificări ───────────────────────────────────────────────────────────────────────────────

/** Where a notification leads in the app, when the app has that page. */
function appPath(url: string | null | undefined): string | null {
  if (!url) return null;
  const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/(ro|en)(?=\/)/, '');
  const known = [/^\/trails\/[^/]+$/, /^\/community/, /^\/tours\/[^/]+$/, /^\/alerts/, /^\/news/, /^\/events/];
  if (!known.some((pattern) => pattern.test(path))) return null;
  return path.replace(/^\/trails\//, '/trail/');
}

function NotificationsList(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['notifications'], queryFn: ({ signal }) => fetchNotifications(signal) });
  const readAll = useMutation({
    mutationFn: readAllNotifications,
    onSuccess: () => void client.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const readOne = useMutation({
    mutationFn: readNotification,
    onSuccess: () => void client.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const items = list.data?.items ?? [];
  const unread = items.some((item) => item.read_at === null);
  const unknown = t('state.unknown');

  const open = (item: AppNotification) => {
    if (item.read_at === null) readOne.mutate(item.id);
    const path = appPath(item.url);
    if (path) router.push(path as never);
  };

  return (
    <Screen onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {unread ? (
        <SecondaryButton label={t('notifications.readAll')} disabled={readAll.isPending} onPress={() => readAll.mutate()} />
      ) : null}
      {readAll.isError || readOne.isError ? <ErrorView error={readAll.error ?? readOne.error} /> : null}
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorView error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('notifications.empty')} body={t('notifications.emptyBody')} />
      ) : (
        items.map((item) => (
          <Card key={item.id} onPress={() => open(item)} label={pick(item.title, locale) ?? unknown}>
            <View style={kitStyles.row}>
              {item.read_at === null ? (
                <View
                  accessibilityLabel={t('notifications.unread')}
                  style={[styles.unreadDot, { backgroundColor: palette.accent, borderColor: palette['on-accent'] }]}
                />
              ) : null}
              <View style={styles.flex}>
                <Text style={{ color: palette.text, fontSize: 16, fontWeight: item.read_at === null ? '700' : '500' }}>
                  {pick(item.title, locale) ?? unknown}
                </Text>
              </View>
            </View>
            {pick(item.body, locale) ? <Muted numberOfLines={3}>{pick(item.body, locale)}</Muted> : null}
            <Muted>{formatAgo(item.created_at, locale, unknown)}</Muted>
          </Card>
        ))
      )}
    </Screen>
  );
}

export function NotificationsScreen(): ReactNode {
  return (
    <RequireLogin>
      <NotificationsList />
    </RequireLogin>
  );
}

// ── Echipament ───────────────────────────────────────────────────────────────────────────────

function GearLists(): ReactNode {
  const t = useTranslations('mobile-more');
  const { locale } = usePreferences();
  const router = useRouter();
  const lists = useQuery({ queryKey: ['gear-lists'], queryFn: ({ signal }) => fetchGearLists(signal) });
  const items = lists.data?.items ?? [];
  const unknown = t('state.unknown');
  return (
    <Screen onRefresh={() => void lists.refetch()} refreshing={lists.isRefetching}>
      <Intro>{t('gear.intro')}</Intro>
      {lists.isPending ? (
        <Loading />
      ) : lists.isError ? (
        <ErrorView error={lists.error} onRetry={() => void lists.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('gear.empty')} body={t('gear.emptyBody')} />
      ) : (
        items.map((list) => {
          const packed = list.items.filter((item) => item.checked).length;
          return (
            <Card key={list.id} onPress={() => router.push(`/gear/${list.id}` as never)} label={list.name}>
              <CardTitle>{list.name}</CardTitle>
              <Progress value={list.items.length === 0 ? 0 : packed / list.items.length} />
              <Muted>{t('gear.items', { packed, total: list.items.length })}</Muted>
              <Muted>{t('gear.weight', { value: formatWeight(list.total_weight_g, locale, unknown) })}</Muted>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

export function GearScreen(): ReactNode {
  return (
    <RequireLogin>
      <GearLists />
    </RequireLogin>
  );
}

function Progress({ value }: { value: number }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={[styles.track, { backgroundColor: palette['surface-muted'] }]}>
      <View style={[styles.fill, { backgroundColor: palette.accent, width: `${Math.round(value * 100)}%` }]} />
    </View>
  );
}

function Check({ checked }: { checked: boolean }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View
      style={[
        styles.check,
        { borderColor: checked ? palette.accent : palette['border-strong'], backgroundColor: checked ? palette.accent : 'transparent' },
      ]}
    >
      {checked ? (
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={palette['on-accent']} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <Path d="m5 12 5 5 9-10" />
        </Svg>
      ) : null}
    </View>
  );
}

function GearListDetail({ id }: { id: string }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const client = useQueryClient();
  const list = useQuery({ queryKey: ['gear-list', id], queryFn: ({ signal }) => fetchGearList(id, signal) });
  const save = useMutation({
    mutationFn: (items: GearItem[]) => updateGearList(id, items),
    onSuccess: (next) => {
      client.setQueryData(['gear-list', id], next);
      void client.invalidateQueries({ queryKey: ['gear-lists'] });
    },
  });
  const unknown = t('state.unknown');
  if (list.isPending) return <Loading />;
  if (list.isError) return <ErrorView error={list.error} onRetry={() => void list.refetch()} />;
  const data = list.data;
  const packed = data.items.filter((item) => item.checked).length;
  const toggle = (item: GearItem) =>
    save.mutate(data.items.map((entry) => (entry.id === item.id ? { ...entry, checked: !entry.checked } : entry)));
  return (
    <Screen>
      <CardTitle>{data.name}</CardTitle>
      <Progress value={data.items.length === 0 ? 0 : packed / data.items.length} />
      <Muted>{t('gear.items', { packed, total: data.items.length })}</Muted>
      <Muted>{t('gear.weight', { value: formatWeight(data.total_weight_g, locale, unknown) })}</Muted>
      {data.unknown_weight_count ? <Muted>{t('gear.unknownWeight', { count: data.unknown_weight_count })}</Muted> : null}
      {save.isError ? (
        <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
          ⚠ {t('gear.saveFailed')}
        </Text>
      ) : null}
      <Card style={styles.noPad}>
        {data.items.map((item, index) => (
          <Pressable
            key={item.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.checked, disabled: save.isPending }}
            disabled={save.isPending}
            onPress={() => toggle(item)}
            style={({ pressed }) => [
              styles.gearRow,
              index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
              pressed && { backgroundColor: palette['surface-muted'] },
            ]}
          >
            <Check checked={item.checked} />
            <Text
              style={{
                flex: 1,
                color: item.checked ? palette['text-muted'] : palette.text,
                fontSize: 16,
                textDecorationLine: item.checked ? 'line-through' : 'none',
              }}
            >
              {item.name}
            </Text>
            <Muted>{formatWeight(item.weight_g, locale, '–')}</Muted>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

export function GearListScreen({ id }: { id: string }): ReactNode {
  return (
    <RequireLogin>
      <GearListDetail id={id} />
    </RequireLogin>
  );
}

// ── Favorite ─────────────────────────────────────────────────────────────────────────────────

/** The heart of a trail or a place: filled when it is a favourite. One tap adds or removes it. */
export function useFavorite(kind: 'trail' | 'place', id: string | null | undefined) {
  const client = useQueryClient();
  // Every trail card reads this list: a failed read (signed out) is not tried again by each card
  // that appears while scrolling, or the hearts would come and go and the list would flicker.
  const ids = useQuery({
    queryKey: favoriteIdsKey,
    queryFn: ({ signal }) => fetchFavoriteIds(signal),
    retry: false,
    retryOnMount: false,
    staleTime: 60_000,
  });
  const on = Boolean(id && (kind === 'trail' ? ids.data?.trails : ids.data?.places)?.includes(id));
  const mutation = useMutation({
    mutationFn: (next: boolean) => setFavorite(kind, id ?? '', next),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: favoriteIdsKey });
      void client.invalidateQueries({ queryKey: ['favorites'] });
      void client.invalidateQueries({ queryKey: ['saved-trails'] });
    },
  });
  return {
    on,
    // No heart until the list is known, so a card does not change size when it arrives.
    signedOut: ids.data === undefined,
    busy: mutation.isPending,
    failed: mutation.isError,
    toggle: () => {
      if (id) mutation.mutate(!on);
    },
  };
}

/** A heart button that pops when tapped (no motion when the phone asks for less). */
export function HeartButton({
  on,
  onPress,
  disabled,
  size = 44,
}: {
  on: boolean;
  onPress(): void;
  disabled?: boolean;
  size?: number;
}): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette } = usePreferences();
  const scale = useRef(new Animated.Value(1)).current;
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
  }, []);
  const press = () => {
    if (!reduce) {
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.25, duration: 120, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, friction: 4, useNativeDriver: true }),
      ]).start();
    }
    onPress();
  };
  const red = palette['mark-red'];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={on ? t('trail.unfavorite') : t('trail.favorite')}
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={press}
      style={[
        styles.heart,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: palette.surface, borderColor: on ? red : palette.border },
      ]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Svg width={20} height={20} viewBox="0 0 24 24" fill={on ? red : 'none'} stroke={on ? red : palette.text} strokeWidth={2} strokeLinejoin="round">
          <Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

type FavoritesTab = 'trails' | 'places';

function FavoritesLists(): ReactNode {
  const t = useTranslations('mobile-more');
  const { locale } = usePreferences();
  const router = useRouter();
  const client = useQueryClient();
  const [tab, setTab] = useState<FavoritesTab>('trails');
  const trails = useQuery({ queryKey: ['saved-trails', 'favorites'], queryFn: ({ signal }) => fetchSavedTrails(signal) });
  const places = useQuery({ queryKey: ['favorites', 'places'], queryFn: ({ signal }) => fetchFavoritePlaces(signal) });
  const remove = useMutation({
    mutationFn: ({ kind, id }: { kind: 'trail' | 'place'; id: string }) => setFavorite(kind, id, false),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['saved-trails'] });
      void client.invalidateQueries({ queryKey: ['favorites'] });
    },
  });
  const unknown = t('state.unknown');
  const query = tab === 'trails' ? trails : places;
  return (
    <Screen onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <ChipRow>
        <Chip label={t('favorites.trails')} selected={tab === 'trails'} onPress={() => setTab('trails')} count={trails.data?.items.length ?? null} />
        <Chip label={t('favorites.places')} selected={tab === 'places'} onPress={() => setTab('places')} count={places.data?.items.length ?? null} />
      </ChipRow>
      {remove.isError ? <ErrorView error={remove.error} /> : null}
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorView error={query.error} onRetry={() => void query.refetch()} />
      ) : tab === 'trails' ? (
        (trails.data?.items.length ?? 0) === 0 ? (
          <Empty title={t('favorites.emptyTrails')} body={t('favorites.emptyTrailsBody')} />
        ) : (
          trails.data?.items.map(({ trail, saved_at }) => (
            <Card key={trail.id} onPress={() => router.push(`/trail/${trail.slug}` as never)} label={trail.name}>
              <View style={[kitStyles.row, styles.between]}>
                <View style={styles.flex}>
                  <CardTitle>{trail.name}</CardTitle>
                </View>
                <HeartButton on disabled={remove.isPending} onPress={() => remove.mutate({ kind: 'trail', id: trail.id })} size={40} />
              </View>
              <View style={kitStyles.stats}>
                <Stat label={t('planner.length')} value={formatKm(trail.length_m, locale, unknown)} />
                <Stat label={t('planner.ascent')} value={formatMeters(trail.ascent_m, locale, unknown)} />
                <Stat label={t('planner.duration')} value={formatDuration(trail.duration_s, unknown)} />
              </View>
              <Muted>{t('favorites.savedOn', { date: formatDate(saved_at, locale, unknown) })}</Muted>
            </Card>
          ))
        )
      ) : (places.data?.items.length ?? 0) === 0 ? (
        <Empty title={t('favorites.emptyPlaces')} body={t('favorites.emptyPlacesBody')} />
      ) : (
        places.data?.items.map((place) => (
          <Card key={place.id}>
            <View style={[kitStyles.row, styles.between]}>
              <View style={styles.flex}>
                <Badge
                  label={t.has(`favorites.category.${place.category}`) ? t(`favorites.category.${place.category}`) : t('favorites.category.other')}
                />
                <CardTitle>{place.name ?? unknown}</CardTitle>
              </View>
              <HeartButton on disabled={remove.isPending} onPress={() => remove.mutate({ kind: 'place', id: place.id })} size={40} />
            </View>
            {place.ele_m != null ? <Muted>{formatMeters(place.ele_m, locale, unknown)}</Muted> : null}
            <Muted>{t('favorites.savedOn', { date: formatDate(place.saved_at, locale, unknown) })}</Muted>
          </Card>
        ))
      )}
    </Screen>
  );
}

export function FavoritesScreen(): ReactNode {
  return (
    <RequireLogin>
      <FavoritesLists />
    </RequireLogin>
  );
}

// ── Activitatea mea ──────────────────────────────────────────────────────────────────────────

function bucketLabel(bucket: StatBucket, period: StatPeriod, locale: string): string {
  const date = new Date(bucket.start);
  if (Number.isNaN(date.getTime())) return '';
  const tag = locale === 'en' ? 'en-GB' : 'ro-RO';
  if (period === 'year') return String(date.getFullYear());
  if (period === 'month') return date.toLocaleDateString(tag, { month: 'short' });
  return date.toLocaleDateString(tag, { day: 'numeric', month: 'numeric' });
}

/** Bars of the distance per bucket; they grow once when the data arrives (not with less motion). */
function Bars({ buckets, period }: { buckets: StatBucket[]; period: StatPeriod }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const grow = useRef(new Animated.Value(0)).current;
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!alive) return;
      if (reduce) grow.setValue(1);
      else {
        grow.setValue(0);
        Animated.timing(grow, { toValue: 1, duration: 500, useNativeDriver: false }).start();
      }
    });
    return () => {
      alive = false;
    };
  }, [buckets, grow]);
  const shown = period === 'week' ? buckets.slice(-12) : buckets;
  const max = Math.max(1, ...shown.map((bucket) => bucket.distance_m));
  const active = selected !== null ? shown[selected] : null;
  return (
    <Card>
      <Muted>{t('dashboard.chart', { period: t(`dashboard.period.${period}`).toLowerCase() })}</Muted>
      <View style={styles.chart} accessibilityRole="image" accessibilityLabel={t('dashboard.chart', { period: t(`dashboard.period.${period}`) })}>
        {shown.map((bucket, index) => (
          <Pressable
            key={bucket.start}
            accessibilityRole="button"
            accessibilityLabel={`${bucketLabel(bucket, period, locale)}: ${formatKm(bucket.distance_m, locale, '0 km')}`}
            onPress={() => setSelected(selected === index ? null : index)}
            style={styles.barSlot}
          >
            <View style={styles.barTrack}>
              <Animated.View
                style={[
                  styles.bar,
                  {
                    backgroundColor: selected === index ? palette.brand : palette.accent,
                    height: grow.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0%', `${Math.max(bucket.distance_m > 0 ? 4 : 0, (bucket.distance_m / max) * 100)}%`],
                    }),
                  },
                ]}
              />
            </View>
            <Text style={[styles.barLabel, { color: palette['text-muted'] }]} numberOfLines={1}>
              {bucketLabel(bucket, period, locale)}
            </Text>
          </Pressable>
        ))}
      </View>
      {active ? (
        <View style={kitStyles.stats}>
          <Stat label={bucketLabel(active, period, locale)} value={formatKm(active.distance_m, locale, '0 km')} />
          <Stat label={t('dashboard.count')} value={String(active.count)} />
          <Stat label={t('dashboard.ascent')} value={formatMeters(active.ascent_m, locale, '0 m')} />
        </View>
      ) : null}
    </Card>
  );
}

function Dashboard(): ReactNode {
  const t = useTranslations('mobile-more');
  const { locale, palette } = usePreferences();
  const router = useRouter();
  const [period, setPeriod] = useState<StatPeriod>('month');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const stats = useQuery({ queryKey: ['activity-stats', period, year], queryFn: ({ signal }) => fetchStats(period, year, signal) });
  const totals = stats.data?.totals;
  const current = new Date().getFullYear();
  return (
    <Screen onRefresh={() => void stats.refetch()} refreshing={stats.isRefetching}>
      <ChipRow>
        {STAT_PERIODS.map((key) => (
          <Chip key={key} label={t(`dashboard.period.${key}`)} selected={period === key} onPress={() => setPeriod(key)} />
        ))}
      </ChipRow>
      {period !== 'year' ? (
        <View style={[kitStyles.row, styles.between]}>
          <SecondaryButton label={`‹ ${year - 1}`} onPress={() => setYear(year - 1)} />
          <Text style={[styles.year, { color: palette.text }]}>{year}</Text>
          <SecondaryButton label={`${year + 1} ›`} disabled={year >= current} onPress={() => setYear(year + 1)} />
        </View>
      ) : null}
      {stats.isPending ? (
        <Loading />
      ) : stats.isError ? (
        <ErrorView error={stats.error} onRetry={() => void stats.refetch()} />
      ) : !totals || totals.count === 0 ? (
        <Empty
          title={t('dashboard.empty')}
          body={t('dashboard.emptyBody')}
          action={<PrimaryButton label={t('dashboard.record')} onPress={() => router.push('/record')} />}
        />
      ) : (
        <>
          <View style={styles.tiles}>
            <Tile label={t('dashboard.count')} value={String(totals.count)} />
            <Tile label={t('dashboard.distance')} value={formatKm(totals.distance_m, locale, '0 km')} />
            <Tile label={t('dashboard.time')} value={formatDuration(totals.moving_time_s, '0 min')} />
            <Tile label={t('dashboard.ascent')} value={formatMeters(totals.ascent_m, locale, '0 m')} />
          </View>
          <Bars buckets={stats.data.buckets} period={period} />
        </>
      )}
    </Screen>
  );
}

function Tile({ label, value }: { label: string; value: string }): ReactNode {
  const { palette } = usePreferences();
  return (
    <View style={[styles.tile, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Text style={{ color: palette['text-muted'], fontSize: 13 }}>{label}</Text>
      <Text style={{ color: palette.text, fontSize: 22, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

export function DashboardScreen(): ReactNode {
  return (
    <RequireLogin>
      <Dashboard />
    </RequireLogin>
  );
}

/** A small heart over a card's corner, for lists of trails. */
export function CardHeart({ trailId }: { trailId: string }): ReactNode {
  const favorite = useFavorite('trail', trailId);
  if (favorite.signedOut) return null;
  return <HeartButton on={favorite.on} disabled={favorite.busy} onPress={favorite.toggle} size={40} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 4 },
  between: { justifyContent: 'space-between' },
  unreadDot: { width: 10, height: 10, borderRadius: 5 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  noPad: { padding: 0, gap: 0 },
  gearRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14 },
  heart: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 160, gap: 4 },
  barSlot: { flex: 1, height: '100%', alignItems: 'center', gap: 4 },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  barLabel: { fontSize: 10 },
  year: { fontSize: 18, fontWeight: '700' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderRadius: 16, padding: 14, gap: 4 },
});
