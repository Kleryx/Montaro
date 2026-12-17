import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { FlatList, Image, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import {
  Avatar,
  Badge,
  Card,
  CardTitle,
  Chip,
  ChipRow,
  Empty,
  ErrorView,
  InfoRow,
  Intro,
  kitStyles,
  Loading,
  Muted,
  PrimaryButton,
  RequireLogin,
  Screen,
  SearchField,
  SecondaryButton,
} from '@/components/kit';
import { Text } from '@/components/ui/Text';
import { useMe } from '@/features/auth';
import { peakIcon } from '@/features/hub/icons';
import { usePreferences } from '@/providers/preferences';
import { useTabBarSpace } from '@/lib/tab-bar-space';

import {
  fetchMyTours,
  fetchPeaks,
  fetchTour,
  fetchTours,
  joinTour,
  leaveTour,
  PEAK_PAGE,
  type Tour,
  TOUR_LEVELS,
  type TourLevel,
} from './api';
import { formatDateTime, formatDuration, formatKm, formatMeters, formatMoney } from './format';

// ── Vârfuri ──────────────────────────────────────────────────────────────────────────────────

/** The peaks, highest first as the server lists them, with a search by name. */
export function PeaksList({ header }: { header?: ReactNode }): ReactNode {
  const space = useTabBarSpace();
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const peaks = useInfiniteQuery({
    queryKey: ['peaks', q],
    queryFn: ({ pageParam, signal }) => fetchPeaks({ q, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length === PEAK_PAGE && (last.total == null || loaded < last.total) ? loaded : undefined;
    },
  });
  const items = peaks.data?.pages.flatMap((page) => page.items) ?? [];
  const total = peaks.data?.pages[0]?.total ?? null;
  const unknown = t('state.unknown');

  const top = (
    <View style={styles.listHead}>
      {header}
      <SearchField value={text} onChangeText={setText} placeholder={t('peaks.search')} onSubmit={() => setQ(text)} />
      {total != null ? <Muted>{t('peaks.count', { count: total.toLocaleString(locale === 'en' ? 'en-GB' : 'ro-RO') })}</Muted> : null}
      {peaks.isPending ? <Loading /> : null}
      {peaks.isError ? <ErrorView error={peaks.error} onRetry={() => void peaks.refetch()} /> : null}
      {!peaks.isPending && !peaks.isError && items.length === 0 ? (
        <Empty title={t('peaks.empty')} body={t('peaks.emptyBody')} />
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={items}
      keyExtractor={(peak) => peak.id}
      ListHeaderComponent={top}
      contentContainerStyle={[styles.list, { paddingBottom: 40 + space }]}
      style={{ backgroundColor: palette.bg }}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (peaks.hasNextPage && !peaks.isFetchingNextPage) void peaks.fetchNextPage();
      }}
      ListFooterComponent={
        <View style={styles.footer}>
          {peaks.isFetchingNextPage ? <Loading /> : null}
          <Muted>{t('peaks.attribution')}</Muted>
        </View>
      }
      renderItem={({ item: peak, index }) => {
        const coordinates = peak.geometry?.coordinates;
        return (
          <Card
            style={styles.peak}
            label={`${peak.name ?? unknown}, ${formatMeters(peak.ele_m, locale, unknown)}`}
            onPress={
              coordinates
                ? () =>
                    router.push({
                      pathname: '/',
                      params: { lon: String(coordinates[0]), lat: String(coordinates[1]), zoom: '13' },
                    } as never)
                : undefined
            }
          >
            <View style={kitStyles.row}>
              <View style={[styles.peakIcon, { backgroundColor: index < 3 && q === '' ? palette.accent : palette['surface-muted'] }]}>
                {peakIcon(index < 3 && q === '' ? palette['on-accent'] : palette.text)}
              </View>
              <View style={styles.flex}>
                <Text style={[styles.peakName, { color: palette.text }]} numberOfLines={1}>
                  {peak.name ?? unknown}
                </Text>
                <Muted numberOfLines={1}>{peak.massif ?? unknown}</Muted>
              </View>
              <Text style={[styles.ele, { color: palette.text }]}>{formatMeters(peak.ele_m, locale, unknown)}</Text>
            </View>
          </Card>
        );
      }}
    />
  );
}

export function PeaksScreen(): ReactNode {
  return <PeaksList />;
}

// ── Ture de grup ─────────────────────────────────────────────────────────────────────────────

const DIFFICULTY_TONE: Record<string, 'green' | 'yellow' | 'red'> = {
  easy: 'green',
  moderate: 'yellow',
  demanding: 'red',
};

function TourCard({ tour }: { tour: Tour }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const unknown = t('state.unknown');
  const cover = tour.trail?.cover?.urls?.medium_1024 ?? tour.trail?.cover?.urls?.thumb_400 ?? null;
  const difficulty = t.has(`tours.difficultyValue.${tour.difficulty}`) ? t(`tours.difficultyValue.${tour.difficulty}`) : unknown;
  return (
    <Card style={styles.tourCard} onPress={() => router.push(`/tours/${tour.id}` as never)} label={tour.title}>
      {cover ? (
        <Image source={{ uri: cover }} style={styles.cover} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.cover, styles.coverEmpty, { backgroundColor: palette['surface-muted'] }]}>
          {peakIcon(palette['text-muted'])}
        </View>
      )}
      <View style={styles.tourBody}>
        <Text style={[styles.when, { color: palette.brand }]}>{formatDateTime(tour.start_at, locale, unknown)}</Text>
        <CardTitle>{tour.title}</CardTitle>
        <View style={kitStyles.wrap}>
          <Badge label={difficulty} tone={DIFFICULTY_TONE[tour.difficulty] ?? 'neutral'} />
          <Badge label={tour.cost ? formatMoney(tour.cost.amount, tour.cost.currency, locale) : t('tours.costFree')} />
          <Badge label={t('tours.seats', { count: tour.seats_left })} tone={tour.seats_left > 0 ? 'accent' : 'neutral'} />
        </View>
        <View style={kitStyles.row}>
          <Avatar name={tour.organizer.display_name} uri={tour.organizer.avatar} size={28} />
          <Muted numberOfLines={1}>
            {tour.organizer.display_name}
            {tour.guide_verified_at ? ` · ${t('tours.verifiedGuide')}` : ''}
          </Muted>
        </View>
      </View>
    </Card>
  );
}

function ToursFeed({ header }: { header?: ReactNode }): ReactNode {
  const space = useTabBarSpace();
  const t = useTranslations('mobile-more');
  const { palette } = usePreferences();
  const [free, setFree] = useState(false);
  const tours = useInfiniteQuery({
    queryKey: ['group-tours', free],
    queryFn: ({ pageParam, signal }) => fetchTours({ free, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = tours.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <FlatList
      data={items}
      keyExtractor={(tour) => tour.id}
      style={{ backgroundColor: palette.bg }}
      contentContainerStyle={[styles.list, { paddingBottom: 40 + space }]}
      ListHeaderComponent={
        <View style={styles.listHead}>
          {header}
          <Intro>{t('tours.intro')}</Intro>
          <ChipRow>
            <Chip label={t('tours.all')} selected={!free} onPress={() => setFree(false)} />
            <Chip label={t('tours.free')} selected={free} onPress={() => setFree(true)} />
          </ChipRow>
          {tours.isPending ? <Loading /> : null}
          {tours.isError ? <ErrorView error={tours.error} onRetry={() => void tours.refetch()} /> : null}
          {!tours.isPending && !tours.isError && items.length === 0 ? (
            <Empty title={t('tours.empty')} body={t('tours.emptyBody')} />
          ) : null}
        </View>
      }
      renderItem={({ item }) => <TourCard tour={item} />}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (tours.hasNextPage && !tours.isFetchingNextPage) void tours.fetchNextPage();
      }}
      ListFooterComponent={tours.isFetchingNextPage ? <Loading /> : null}
    />
  );
}

/** The group tours, for the Explore tab and its own page; they need an account. */
export function ToursList({ header }: { header?: ReactNode }): ReactNode {
  const me = useMe();
  const { palette } = usePreferences();
  if (me.data) return <ToursFeed header={header} />;
  return (
    <View style={[styles.flex, { backgroundColor: palette.bg }]}>
      <View style={styles.list}>
        {header}
        <RequireLogin>{null}</RequireLogin>
      </View>
    </View>
  );
}

export function ToursScreen(): ReactNode {
  return <ToursList />;
}

function MyToursList(): ReactNode {
  const t = useTranslations('mobile-more');
  const router = useRouter();
  const tours = useQuery({ queryKey: ['group-tours', 'mine'], queryFn: ({ signal }) => fetchMyTours(signal) });
  const items = tours.data?.items ?? [];
  return (
    <Screen onRefresh={() => void tours.refetch()} refreshing={tours.isRefetching}>
      {tours.isPending ? (
        <Loading />
      ) : tours.isError ? (
        <ErrorView error={tours.error} onRetry={() => void tours.refetch()} />
      ) : items.length === 0 ? (
        <Empty
          title={t('tours.mineEmpty')}
          body={t('tours.mineEmptyBody')}
          action={<PrimaryButton label={t('tours.seeAll')} onPress={() => router.push('/tours' as never)} />}
        />
      ) : (
        items.map((tour) => <TourCard key={tour.id} tour={tour} />)
      )}
    </Screen>
  );
}

export function MyToursScreen(): ReactNode {
  return (
    <RequireLogin>
      <MyToursList />
    </RequireLogin>
  );
}

function TourDetail({ id }: { id: string }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const client = useQueryClient();
  const [picking, setPicking] = useState(false);
  const tour = useQuery({ queryKey: ['group-tour', id], queryFn: ({ signal }) => fetchTour(id, signal) });
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['group-tour', id] });
    void client.invalidateQueries({ queryKey: ['group-tours'] });
  };
  const join = useMutation({
    mutationFn: (level: TourLevel) => joinTour(id, level),
    onSuccess: () => {
      setPicking(false);
      refresh();
    },
  });
  const leave = useMutation({ mutationFn: () => leaveTour(id), onSuccess: refresh });
  const unknown = t('state.unknown');
  if (tour.isPending) return <Loading />;
  if (tour.isError) return <ErrorView error={tour.error} onRetry={() => void tour.refetch()} />;
  const data = tour.data;
  const cover = data.trail?.cover?.urls?.large_2048 ?? data.trail?.cover?.urls?.medium_1024 ?? null;
  const tr = (group: string, value: string | null | undefined) =>
    value && t.has(`tours.${group}.${value}`) ? t(`tours.${group}.${value}`) : (value ?? unknown);
  const busy = join.isPending || leave.isPending;
  return (
    <Screen onRefresh={() => void tour.refetch()} refreshing={tour.isRefetching}>
      {cover ? <Image source={{ uri: cover }} style={styles.hero} accessibilityIgnoresInvertColors /> : null}
      <Text style={[styles.when, { color: palette.brand }]}>{formatDateTime(data.start_at, locale, unknown)}</Text>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {data.title}
      </Text>
      <View style={kitStyles.wrap}>
        <Badge label={tr('difficultyValue', data.difficulty)} tone={DIFFICULTY_TONE[data.difficulty] ?? 'neutral'} />
        <Badge label={data.cost ? formatMoney(data.cost.amount, data.cost.currency, locale) : t('tours.costFree')} />
        <Badge label={t('tours.seats', { count: data.seats_left })} tone={data.seats_left > 0 ? 'accent' : 'neutral'} />
        {data.status !== 'published' ? <Badge label={tr('statusValue', data.status)} tone="red" /> : null}
      </View>

      <Card>
        <View style={kitStyles.row}>
          <Avatar name={data.organizer.display_name} uri={data.organizer.avatar} size={44} />
          <View style={styles.flex}>
            <Muted>{t('tours.organizer')}</Muted>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 16 }}>{data.organizer.display_name}</Text>
          </View>
          {data.guide_verified_at ? <Badge label={t('tours.verifiedGuide')} tone="green" /> : null}
        </View>
      </Card>

      {/* Join or leave: what the server says the person may do, nothing assumed. */}
      {data.is_organizer ? (
        <Muted>{t('tours.organizing')}</Muted>
      ) : data.joined ? (
        <Card>
          <Text style={{ color: palette.text, fontWeight: '600' }}>
            {data.my_status === 'pending' ? t('tours.pending') : t('tours.joined')}
          </Text>
          <SecondaryButton label={t('tours.leave')} tone="danger" disabled={busy} onPress={() => leave.mutate()} />
        </Card>
      ) : data.seats_left <= 0 ? (
        <Muted>{t('tours.full')}</Muted>
      ) : data.status === 'published' ? (
        picking ? (
          <Card>
            <Text style={{ color: palette.text, fontWeight: '700' }}>{t('tours.joinPick')}</Text>
            <View style={kitStyles.wrap}>
              {TOUR_LEVELS.map((level) => (
                <Chip key={level} label={t(`tours.levelValue.${level}`)} onPress={busy ? undefined : () => join.mutate(level)} />
              ))}
            </View>
          </Card>
        ) : (
          <PrimaryButton label={t('tours.join')} onPress={() => setPicking(true)} />
        )
      ) : null}
      {join.isError || leave.isError ? <ErrorView error={join.error ?? leave.error} /> : null}

      <Card>
        <InfoRow label={t('tours.start')} value={formatDateTime(data.start_at, locale, unknown)} />
        <InfoRow label={t('tours.meeting')} value={data.meeting_point?.label ?? unknown} />
        <InfoRow label={t('tours.level')} value={tr('levelValue', data.required_level)} />
        <InfoRow label={t('tours.language')} value={data.language ?? unknown} />
        <InfoRow label={t('tours.participants')} value={`${data.participant_count} / ${data.capacity}`} />
      </Card>

      {data.trail ? (
        <Card
          onPress={data.trail.slug ? () => router.push(`/trail/${data.trail?.slug}` as never) : undefined}
          label={data.trail.name}
        >
          <Muted>{t('tours.trail')}</Muted>
          <CardTitle>{data.trail.name}</CardTitle>
          <View style={kitStyles.stats}>
            <Muted>{formatKm(data.trail.length_m, locale, unknown)}</Muted>
            <Muted>↑ {formatMeters(data.trail.ascent_m, locale, unknown)}</Muted>
            <Muted>{formatDuration(data.trail.duration_s, unknown)}</Muted>
          </View>
        </Card>
      ) : null}

      {data.description ? (
        <Card>
          <Muted>{t('tours.description')}</Muted>
          <Text style={{ color: palette.text, fontSize: 16, lineHeight: 23 }}>{data.description}</Text>
        </Card>
      ) : null}
      {data.included ? (
        <Card>
          <Muted>{t('tours.included')}</Muted>
          <Text style={{ color: palette.text, fontSize: 15 }}>{data.included}</Text>
        </Card>
      ) : null}
      {data.gear ? (
        <Card>
          <Muted>{t('tours.gear')}</Muted>
          <Text style={{ color: palette.text, fontSize: 15 }}>{data.gear}</Text>
        </Card>
      ) : null}
      <Muted>{t('tours.intro')}</Muted>
    </Screen>
  );
}

export function TourScreen({ id }: { id: string }): ReactNode {
  return (
    <RequireLogin>
      <TourDetail id={id} />
    </RequireLogin>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  list: { padding: 16, paddingBottom: 40, gap: 10 },
  listHead: { gap: 12, marginBottom: 4 },
  footer: { paddingVertical: 12, gap: 8 },
  peak: { paddingVertical: 10 },
  peakIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  peakName: { fontSize: 16, fontWeight: '700' },
  ele: { fontSize: 16, fontWeight: '700' },
  tourCard: { padding: 0, gap: 0 },
  cover: { width: '100%', height: 150 },
  coverEmpty: { alignItems: 'center', justifyContent: 'center' },
  tourBody: { padding: 14, gap: 8 },
  when: { fontSize: 14, fontWeight: '700' },
  separator: { height: 10 },
  hero: { width: '100%', height: 200, borderRadius: 16 },
  title: { fontSize: 24, fontWeight: '700', lineHeight: 30 },
});
