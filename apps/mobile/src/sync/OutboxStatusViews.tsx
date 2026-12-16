import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { Button } from '@/features/auth/ui';
import { usePreferences } from '@/providers/preferences';

import { useOutboxStatus, useSync } from './context';

/** „{n} elemente se trimit când ai internet”: text plus a glyph, never colour alone. */
export function OutboxBanner(): ReactNode {
  const t = useTranslations('sync');
  const { palette } = usePreferences();
  const { pending, pausedForAuth } = useOutboxStatus();
  if (pending === 0) return null;
  return (
    <View
      accessible
      accessibilityRole="summary"
      testID="outbox-banner"
      style={[styles.banner, { backgroundColor: palette.surface, borderColor: palette.brand }]}
    >
      <Text style={[styles.bannerText, { color: palette.text }]}>
        {'⇅ '}
        {t('banner', { count: pending })}
      </Text>
      {pausedForAuth ? <Text style={{ color: palette.text }}>{t('pausedForAuth')}</Text> : null}
    </View>
  );
}

/** The failed operations, each with „Reîncearcă” and „Renunță”. */
export function OutboxErrorList(): ReactNode {
  const t = useTranslations('sync');
  const { palette } = usePreferences();
  const { outbox, processor } = useSync();
  const { errors } = useOutboxStatus();
  if (errors.length === 0) return null;
  return (
    <View style={styles.list}>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
        {t('errors.title', { count: errors.length })}
      </Text>
      {errors.map((item) => {
        const what = t(`kinds.${kindKey(item.kind)}`);
        return (
          <View
            key={item.id}
            testID={`outbox-error-${item.id}`}
            style={[styles.item, { borderColor: palette['critical-text'] }]}
          >
            <Text style={[styles.itemTitle, { color: palette.text }]}>
              {'✕ '}
              {what}
            </Text>
            <Text style={{ color: palette.text }}>
              {item.message === '' ? t('errors.unknown') : item.message}
            </Text>
            <Button
              variant="secondary"
              label={t('errors.retry')}
              hint={t('errors.retryHint', { what })}
              onPress={() => {
                outbox.retry(item.id);
                void processor.run();
              }}
            />
            <Button
              variant="danger"
              label={t('errors.discard')}
              hint={t('errors.discardHint', { what })}
              onPress={() => outbox.discard(item.id)}
            />
          </View>
        );
      })}
    </View>
  );
}

export const KNOWN_KINDS = ['activity', 'saved_trail', 'trip_plan', 'check_in', 'report'] as const;

function kindKey(kind: string): string {
  return (KNOWN_KINDS as readonly string[]).includes(kind) ? kind : 'other';
}

const styles = StyleSheet.create({
  banner: { paddingVertical: 8, paddingHorizontal: 16, borderWidth: 1, borderRadius: 8, gap: 4 },
  bannerText: { fontSize: 14, fontWeight: '600' },
  list: { gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  item: { borderWidth: 1, borderRadius: 8, padding: 12, gap: 8 },
  itemTitle: { fontSize: 16, fontWeight: '600' },
});
