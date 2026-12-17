import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
  Screen,
  SearchField,
  SecondaryButton,
} from '@/components/kit';
import { Text } from '@/components/ui/Text';
import { externalIcon } from '@/features/hub/icons';
import { usePreferences } from '@/providers/preferences';

import { fetchAlerts, fetchEvents, fetchGuides, fetchNews, NEWS_CATEGORIES } from './api';
import { formatAgo, formatDate, pick } from './format';

/** Opens a page of another site in the in-app browser; says so when it can't. */
export function useOpenLink(): { open(url: string): void; failed: boolean } {
  const [failed, setFailed] = useState(false);
  return {
    failed,
    open(url: string) {
      setFailed(false);
      WebBrowser.openBrowserAsync(url).catch(() => setFailed(true));
    },
  };
}

function LinkFailed({ show }: { show: boolean }): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette } = usePreferences();
  if (!show) return null;
  return (
    <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
      ⚠ {t('state.actionFailed')}
    </Text>
  );
}

// ── Știri ────────────────────────────────────────────────────────────────────────────────────

export function NewsScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const [category, setCategory] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const link = useOpenLink();
  const news = useInfiniteQuery({
    queryKey: ['news', category, q],
    queryFn: ({ pageParam, signal }) => fetchNews({ category, q, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = news.data?.pages.flatMap((page) => page.items) ?? [];
  const counts = news.data?.pages[0]?.counts ?? null;
  const unknown = t('state.unknown');

  return (
    <Screen onRefresh={() => void news.refetch()} refreshing={news.isRefetching}>
      <Intro>{t('news.intro')}</Intro>
      <SearchField value={text} onChangeText={setText} placeholder={t('news.search')} onSubmit={() => setQ(text)} />
      <ChipRow>
        <Chip label={t('news.all')} selected={category === null} onPress={() => setCategory(null)} />
        {NEWS_CATEGORIES.map((key) => (
          <Chip
            key={key}
            label={t(`news.category.${key}`)}
            count={counts?.categories[key] ?? null}
            selected={category === key}
            onPress={() => setCategory(category === key ? null : key)}
          />
        ))}
      </ChipRow>
      <LinkFailed show={link.failed} />
      {news.isPending ? (
        <Loading />
      ) : news.isError ? (
        <ErrorView error={news.error} onRetry={() => void news.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('news.empty')} body={t('news.emptyBody')} />
      ) : (
        items.map((item) => {
          const source = item.publisher ?? item.source_name ?? unknown;
          return (
            <Card key={item.id} onPress={() => link.open(item.url)} label={`${item.title}. ${t('news.open', { source })}`}>
              <View style={kitStyles.row}>
                <Text style={[styles.source, { color: palette.brand }]} numberOfLines={1}>
                  {source}
                </Text>
                <Muted>· {formatAgo(item.published_at, locale, unknown)}</Muted>
              </View>
              <CardTitle lines={3}>{item.title}</CardTitle>
              {item.summary ? <Muted numberOfLines={3}>{item.summary}</Muted> : null}
              <View style={[kitStyles.row, styles.between]}>
                {item.category && t.has(`news.category.${item.category}`) ? (
                  <Badge label={t(`news.category.${item.category}`)} tone="accent" />
                ) : (
                  <View />
                )}
                {externalIcon(palette['text-muted'])}
              </View>
            </Card>
          );
        })
      )}
      {news.hasNextPage ? (
        <SecondaryButton
          label={t('state.loadMore')}
          disabled={news.isFetchingNextPage}
          onPress={() => void news.fetchNextPage()}
        />
      ) : null}
      <Muted>{t('news.disclaimer')}</Muted>
    </Screen>
  );
}

// ── Alerte oficiale ──────────────────────────────────────────────────────────────────────────

function severityTone(severity: string): 'yellow' | 'red' | 'blue' {
  if (severity === 'severe' || severity === 'critical') return 'red';
  if (severity === 'info') return 'blue';
  return 'yellow';
}

export function AlertsScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const link = useOpenLink();
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: ({ signal }) => fetchAlerts(signal) });
  const unknown = t('state.unknown');
  const items = alerts.data?.items ?? [];
  return (
    <Screen onRefresh={() => void alerts.refetch()} refreshing={alerts.isRefetching}>
      <Intro>{t('alerts.intro')}</Intro>
      <LinkFailed show={link.failed} />
      {alerts.isPending ? (
        <Loading />
      ) : alerts.isError ? (
        <ErrorView error={alerts.error} onRetry={() => void alerts.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('alerts.empty')} body={t('alerts.emptyBody')} />
      ) : (
        items.map((alert) => {
          const severity = t.has(`alerts.severity.${alert.severity}`)
            ? t(`alerts.severity.${alert.severity}`)
            : alert.severity;
          return (
            <Card key={alert.id} style={{ borderLeftWidth: 4, borderLeftColor: palette[`mark-${severityTone(alert.severity)}`] }}>
              <View style={kitStyles.wrap}>
                <Badge label={severity} tone={severityTone(alert.severity)} />
                {alert.active_now ? <Badge label={t('alerts.activeNow')} tone="accent" /> : null}
              </View>
              <CardTitle lines={3}>{pick(alert.title, locale) ?? unknown}</CardTitle>
              {pick(alert.body, locale) ? <Muted>{pick(alert.body, locale)}</Muted> : null}
              {alert.valid_until ? (
                <Muted>{t('alerts.validUntil', { date: formatDate(alert.valid_until, locale, unknown) })}</Muted>
              ) : null}
              {alert.source ? (
                <Pressable
                  accessibilityRole="link"
                  disabled={!alert.source.url}
                  onPress={() => alert.source?.url && link.open(alert.source.url)}
                  style={styles.sourceRow}
                >
                  <Text style={{ color: palette.brand, fontWeight: '600', textDecorationLine: alert.source.url ? 'underline' : 'none' }}>
                    {t('alerts.source', { name: alert.source.name })}
                  </Text>
                </Pressable>
              ) : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

// ── Evenimente ───────────────────────────────────────────────────────────────────────────────

export function EventsScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette, locale } = usePreferences();
  const link = useOpenLink();
  const events = useQuery({ queryKey: ['events'], queryFn: ({ signal }) => fetchEvents(signal) });
  const unknown = t('state.unknown');
  const items = events.data?.items ?? [];
  return (
    <Screen onRefresh={() => void events.refetch()} refreshing={events.isRefetching}>
      <Intro>{t('events.intro')}</Intro>
      <LinkFailed show={link.failed} />
      {events.isPending ? (
        <Loading />
      ) : events.isError ? (
        <ErrorView error={events.error} onRetry={() => void events.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('events.empty')} body={t('events.emptyBody')} />
      ) : (
        items.map((event) => {
          const start = new Date(event.starts_on);
          const valid = !Number.isNaN(start.getTime());
          return (
            <Card key={event.id} onPress={() => link.open(event.official_url)} label={`${event.title}. ${t('events.official')}`}>
              <View style={styles.eventRow}>
                <View style={[styles.dateBox, { backgroundColor: palette.accent }]}>
                  <Text style={[styles.dateDay, { color: palette['on-accent'] }]}>
                    {valid ? start.getDate() : '?'}
                  </Text>
                  <Text style={[styles.dateMonth, { color: palette['on-accent'] }]}>
                    {valid ? start.toLocaleDateString(locale === 'en' ? 'en-GB' : 'ro-RO', { month: 'short' }) : ''}
                  </Text>
                </View>
                <View style={styles.flex}>
                  <Badge label={t.has(`events.kind.${event.kind}`) ? t(`events.kind.${event.kind}`) : t('events.kind.other')} />
                  <CardTitle>{event.title}</CardTitle>
                  <Muted>
                    {formatDate(event.starts_on, locale, unknown)}
                    {event.ends_on ? ` – ${formatDate(event.ends_on, locale, unknown)}` : ''} · {event.place_name}
                  </Muted>
                  <Muted>{t('events.organizer', { name: event.organizer_name })}</Muted>
                </View>
              </View>
              {event.description ? <Muted numberOfLines={3}>{event.description}</Muted> : null}
            </Card>
          );
        })
      )}
      <Muted>{t('events.disclaimer')}</Muted>
    </Screen>
  );
}

// ── Ghizi verificați ─────────────────────────────────────────────────────────────────────────

export function GuidesScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const guides = useQuery({ queryKey: ['verified-guides'], queryFn: ({ signal }) => fetchGuides(signal) });
  const items = guides.data?.items ?? [];
  const unknown = t('state.unknown');
  return (
    <Screen onRefresh={() => void guides.refetch()} refreshing={guides.isRefetching}>
      <Intro>{t('guides.intro')}</Intro>
      {guides.isPending ? (
        <Loading />
      ) : guides.isError ? (
        <ErrorView error={guides.error} onRetry={() => void guides.refetch()} />
      ) : items.length === 0 ? (
        <Empty title={t('guides.empty')} body={t('guides.emptyBody')} />
      ) : (
        items.map((guide) => (
          <Card key={guide.user_id}>
            <CardTitle>{guide.display_name}</CardTitle>
            <Badge label={t('tours.verifiedGuide')} tone="green" />
            <Muted>{t('guides.languages', { list: guide.languages.join(', ') || unknown })}</Muted>
            <Muted>{t('guides.areas', { list: guide.areas.map((area) => area.name).join(', ') || unknown })}</Muted>
          </Card>
        ))
      )}
    </Screen>
  );
}

// ── Tutoriale video ──────────────────────────────────────────────────────────────────────────

/** The web's categories; the clips stay empty until someone on the team checks them (#1031). */
const TUTORIAL_CATEGORIES = ['crampons', 'boots', 'layers', 'backpack', 'poles', 'headlamp'] as const;

export function TutorialsScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const [category, setCategory] = useState<string>(TUTORIAL_CATEGORIES[0]);
  return (
    <Screen>
      <Intro>{t('tutorials.intro')}</Intro>
      <ChipRow>
        {TUTORIAL_CATEGORIES.map((key) => (
          <Chip key={key} label={t(`tutorials.category.${key}`)} selected={category === key} onPress={() => setCategory(key)} />
        ))}
      </ChipRow>
      <Empty title={t('tutorials.pending')} body={t('tutorials.pendingBody')} />
    </Screen>
  );
}

// ── Ajutor ───────────────────────────────────────────────────────────────────────────────────

const HELP_SECTIONS: readonly { id: string; path: string }[] = [
  { id: 'map', path: '/' },
  { id: 'explore', path: '/explore' },
  { id: 'trail', path: '/explore' },
  { id: 'planner', path: '/planner' },
  { id: 'activity', path: '/dashboard' },
  { id: 'safety', path: '/emergency' },
  { id: 'offline', path: '/offline' },
];

export function HelpScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const router = useRouter();
  return (
    <Screen>
      <Intro>{t('help.intro')}</Intro>
      {HELP_SECTIONS.map((section) => (
        <Card key={section.id}>
          <CardTitle>{t(`help.sections.${section.id}.title`)}</CardTitle>
          <Muted>{t(`help.sections.${section.id}.body`)}</Muted>
          <SecondaryButton label={t('help.open')} onPress={() => router.push(section.path as never)} />
        </Card>
      ))}
      <Muted>{t('help.note')}</Muted>
    </Screen>
  );
}

// ── Primii pași ──────────────────────────────────────────────────────────────────────────────

const START_STEPS: readonly { id: string; path: string }[] = [
  { id: 'find', path: '/explore' },
  { id: 'learn', path: '/learn/primul-traseu' },
  { id: 'offline', path: '/offline' },
  { id: 'card', path: '/emergency' },
  { id: 'share', path: '/live-share' },
  { id: 'record', path: '/record' },
];

export function StartScreen(): ReactNode {
  const t = useTranslations('mobile-more');
  const { palette } = usePreferences();
  const router = useRouter();
  return (
    <Screen>
      <Intro>{t('start.intro')}</Intro>
      {START_STEPS.map((step, index) => (
        <Card key={step.id}>
          <View style={kitStyles.row}>
            {/* The steps are a sequence: their number says in which order to do them. */}
            <View style={[styles.step, { backgroundColor: palette.accent }]}>
              <Text style={{ color: palette['on-accent'], fontWeight: '700' }}>{index + 1}</Text>
            </View>
            <View style={styles.flex}>
              <CardTitle>{t(`start.steps.${step.id}.title`)}</CardTitle>
            </View>
          </View>
          <Muted>{t(`start.steps.${step.id}.body`)}</Muted>
          <SecondaryButton label={t(`start.steps.${step.id}.action`)} onPress={() => router.push(step.path as never)} />
        </Card>
      ))}
      <Muted>{t('help.note')}</Muted>
      <PrimaryButton label={t('nav.help')} onPress={() => router.push('/help')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  source: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  between: { justifyContent: 'space-between' },
  sourceRow: { minHeight: 44, justifyContent: 'center' },
  eventRow: { flexDirection: 'row', gap: 12 },
  dateBox: { width: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  dateDay: { fontSize: 22, fontWeight: '700' },
  dateMonth: { fontSize: 13, fontWeight: '600' },
  flex: { flex: 1, gap: 4 },
  step: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
