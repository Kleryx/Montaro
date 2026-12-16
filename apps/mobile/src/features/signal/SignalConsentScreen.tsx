import { useEffect, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { Button } from '../recording/ui';
import { useSignalCollector } from './runtime';

const COLLECTED = ['position', 'network', 'operator'] as const;
const ANDROID = Platform.OS === 'android';

/** Consent and switch-off of the optional signal collection. Nothing is collected before "Accept". */
export function SignalConsentScreen(): ReactNode {
  const t = useTranslations('mobile-signal');
  const { palette } = usePreferences();
  const { collector, snapshot } = useSignalCollector();

  useEffect(() => {
    collector.restore();
  }, [collector]);

  const textColor = { color: palette.text };
  const mutedColor = { color: palette['text-muted'] };

  if (!ANDROID) {
    return (
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, textColor]}>
          {t('title')}
        </Text>
        <Text accessibilityRole="alert" style={[styles.body, textColor]}>
          {t('androidOnly')}
        </Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={[styles.title, textColor]}>
        {t('title')}
      </Text>
      <Text style={[styles.body, mutedColor]}>{t('intro')}</Text>

      <Text accessibilityRole="header" style={[styles.heading, textColor]}>
        {t('collected.title')}
      </Text>
      <View accessible accessibilityRole="list" style={styles.list}>
        {COLLECTED.map((key) => (
          <Text key={key} style={[styles.body, textColor]}>
            {`• ${t(`collected.${key}`)}`}
          </Text>
        ))}
      </View>

      <Text accessibilityRole="header" style={[styles.heading, textColor]}>
        {t('aggregation.title')}
      </Text>
      <Text style={[styles.body, textColor]}>{t('aggregation.body')}</Text>

      <Text accessibilityRole="header" style={[styles.heading, textColor]}>
        {t('stop.title')}
      </Text>
      <Text style={[styles.body, textColor]}>{t('stop.body')}</Text>

      <Text
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.status, { color: snapshot.enabled ? palette.text : palette['text-muted'] }]}
      >
        {snapshot.enabled ? t('status.on') : t('status.off')}
      </Text>
      {snapshot.enabled ? (
        <Text style={[styles.hint, mutedColor]}>{t('status.pending', { count: snapshot.pending })}</Text>
      ) : null}

      {snapshot.error ? (
        <Text accessibilityRole="alert" style={{ color: palette['critical-text'], fontWeight: '600' }}>
          {t(`errors.${snapshot.error}`)}
        </Text>
      ) : null}

      {snapshot.enabled ? (
        <Button label={t('actions.disable')} kind="danger" disabled={snapshot.busy} onPress={() => void collector.disable()} />
      ) : (
        <Button label={t('actions.enable')} disabled={snapshot.busy} onPress={() => void collector.enable()} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  heading: { fontSize: 18, fontWeight: '600', marginTop: 4 },
  body: { fontSize: 16 },
  list: { gap: 4 },
  status: { fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 14 },
});
