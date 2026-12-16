import { type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useFormatter, useTranslations } from 'use-intl';

import { useIsOffline } from '@/lib/network';
import { usePreferences } from '@/providers/preferences';

import type { RetiredDetails, TrailDetail, TrailProfile } from './api';
import { AlertsSection } from './AlertsSection';
import { parseDate } from './format';
import { ProfileSection } from './ProfileSection';
import { TrailActions } from './TrailActions';
import {
  PoiList,
  TrailDescription,
  TrailHeader,
  TrailNotes,
  TrailRelations,
  TrailSource,
  TrailStats,
} from './TrailInfo';
import { TrailMapView } from './TrailMapView';
import { useTrail } from './useTrail';
import { ActionButton, ExternalLink, Notice, Section } from './ui';
import { WeatherSection } from './WeatherSection';

/** The safety note, as on the web: no trail is declared safe. */
function SafetyNote(): ReactNode {
  const t = useTranslations('mobile-trail');
  return (
    <Section title={t('safety.title')}>
      <Notice>{t('safety.text')}</Notice>
    </Section>
  );
}

function Centered({ children }: { children: ReactNode }): ReactNode {
  return <View style={styles.centered}>{children}</View>;
}

/** A retired trail (`410`): the message and the link to OpenStreetMap, no statistics. */
function RetiredView({ details }: { details: RetiredDetails }): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const parsed = parseDate(details.retiredAt);
  const date = parsed ? format.dateTime(parsed, { dateStyle: 'long' }) : null;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {details.name ?? t('retired.title')}
      </Text>
      <Notice alert>{date ? t('retired.message', { date }) : t('retired.messageNoDate')}</Notice>
      {details.osmUrl?.startsWith('https://') ? (
        <ExternalLink label={t('source.viewOnOsm')} url={details.osmUrl} />
      ) : null}
      <Text style={{ color: palette['text-muted'] }}>{t('source.osmAttribution')}</Text>
      <SafetyNote />
    </ScrollView>
  );
}

function TrailBody({
  trail,
  profile,
  offlineSavedAt,
  offlineData,
}: {
  trail: TrailDetail;
  profile: TrailProfile | null;
  /** Epoch ms of the saved data, when the page shows data from the phone. */
  offlineSavedAt: number | null;
  offlineData: boolean;
}): ReactNode {
  const t = useTranslations('mobile-trail');
  const format = useFormatter();
  const { palette } = usePreferences();
  const offline = useIsOffline() || offlineData;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      {offlineData ? (
        <View accessible accessibilityRole="alert" style={[styles.banner, { backgroundColor: palette.warning }]}>
          <IconText glyph="⚠" style={[styles.bannerText, { color: palette['on-warning'] }]}>
            {offlineSavedAt === null
              ? t('offline.bannerNoDate')
              : t('offline.banner', {
                  date: format.dateTime(new Date(offlineSavedAt), { dateStyle: 'long' }),
                })}
          </IconText>
        </View>
      ) : null}
      <TrailHeader trail={trail} />
      <TrailActions trail={trail} />
      <TrailMapView trail={trail} />
      <AlertsSection slug={trail.slug} offline={offline} />
      <TrailStats trail={trail} />
      <TrailNotes trail={trail} />
      <TrailRelations trail={trail} />
      <PoiList trail={trail} />
      <TrailDescription trail={trail} />
      <ProfileSection trail={trail} saved={profile} offline={offline} />
      <WeatherSection slug={trail.slug} offline={offline} />
      <TrailSource trail={trail} />
      <SafetyNote />
    </ScrollView>
  );
}

/** The trail page: online data, or data saved on the phone (with its banner) without a connection. */
export function TrailScreen({ slug }: { slug: string }): ReactNode {
  const t = useTranslations('mobile-trail');
  const { palette } = usePreferences();
  const state = useTrail(slug);
  switch (state.status) {
    case 'loading':
      return (
        <Centered>
          <Text accessibilityRole="progressbar" style={{ color: palette.text }}>
            {t('loading')}
          </Text>
        </Centered>
      );
    case 'notFound':
      return (
        <Centered>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
            {t('notFound.title')}
          </Text>
          <Text style={{ color: palette['text-muted'] }}>{t('notFound.description')}</Text>
        </Centered>
      );
    case 'error':
      return (
        <Centered>
          <Notice alert>{t('error.title')}</Notice>
          <ActionButton label={t('error.retry')} onPress={state.retry} />
        </Centered>
      );
    case 'retired':
      return <RetiredView details={state.details} />;
    case 'offline':
      return (
        <TrailBody
          trail={state.offline.trail}
          profile={state.offline.profile}
          offlineSavedAt={state.offline.savedAt}
          offlineData
        />
      );
    case 'online':
      return <TrailBody trail={state.trail} profile={null} offlineSavedAt={null} offlineData={false} />;
  }
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 20, paddingBottom: 48 },
  centered: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  title: { fontSize: 24, fontWeight: '700' },
  banner: { padding: 12, borderRadius: 12 },
  bannerText: { fontSize: 15, fontWeight: '600' },
});
