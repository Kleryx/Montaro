import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useTranslations } from 'use-intl';

import { SosButton } from '@/components/SosButton';
import { LinkGroup, LinkRow } from '@/components/ui/LinkRow';
import { Text } from '@/components/ui/Text';
import { usePreferences } from '@/providers/preferences';

import { cardIcon, groupIcon, shareIcon, signalIcon } from './icons';

/**
 * "Siguranță", as on the web: the SOS button (here, not floating over every screen, #1315), then
 * the emergency tools.
 */
export function SafetyScreen(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  const router = useRouter();
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('hub.safetyTitle')}
      </Text>
      <SosButton />
      <LinkGroup>
        <LinkRow
          icon={cardIcon}
          label={t('hub.emergency')}
          hint={t('hub.emergencyHint')}
          onPress={() => router.push('/emergency')}
        />
        <LinkRow
          icon={shareIcon}
          label={t('hub.liveShare')}
          hint={t('hub.liveShareHint')}
          onPress={() => router.push('/live-share')}
        />
        <LinkRow
          icon={groupIcon}
          label={t('hub.groups')}
          hint={t('hub.groupsHint')}
          onPress={() => router.push('/group')}
        />
        <LinkRow
          icon={signalIcon}
          label={t('hub.signal')}
          hint={t('hub.signalHint')}
          onPress={() => router.push('/signal')}
        />
      </LinkGroup>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16 },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
});
