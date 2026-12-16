import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useTranslations } from 'use-intl';

import { LinkGroup, LinkRow } from '@/components/ui/LinkRow';
import { Text } from '@/components/ui/Text';
import { Button } from '@/features/auth';
import { TripPlansSection } from '@/features/trip-plan';
import { usePreferences } from '@/providers/preferences';

import { listIcon, offlineIcon, savedIcon } from './icons';

/** "Activitatea mea", as on the web: recording, your activities, what you saved, your trip plans. */
export function ActivityHubScreen(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  const router = useRouter();
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('hub.activityTitle')}
      </Text>
      <Button label={t('hub.record')} onPress={() => router.push('/record')} />
      <LinkGroup>
        <LinkRow
          icon={listIcon}
          label={t('hub.activities')}
          hint={t('hub.activitiesHint')}
          onPress={() => router.push('/activities')}
        />
        <LinkRow
          icon={savedIcon}
          label={t('hub.saved')}
          hint={t('hub.savedHint')}
          onPress={() => router.push('/saved')}
        />
        <LinkRow
          icon={offlineIcon}
          label={t('hub.offline')}
          hint={t('hub.offlineHint')}
          onPress={() => router.push('/offline')}
        />
      </LinkGroup>
      <TripPlansSection />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16 },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
});
