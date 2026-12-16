import { TOUCH_TARGET } from '@montaro/tokens';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useFormatter, useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { useLiveShare } from './runtime';

/** Visible while the location is shared: says so in words and stops it with one tap. */
export function LiveShareBanner(): ReactNode {
  const t = useTranslations('mobile-live-share');
  const format = useFormatter();
  const { palette } = usePreferences();
  const { manager, snapshot } = useLiveShare();
  if (snapshot.status !== 'active' || !snapshot.share) return null;
  const until = format.dateTime(snapshot.share.expiresAt, { timeStyle: 'short' });
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: palette.warning }]}
    >
      <IconText glyph="●" style={[styles.text, { color: palette['on-warning'] }]}>
        {t('banner.text', { time: until })}
      </IconText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('banner.stop')}
        onPress={() => void manager.stop()}
        style={[styles.stop, { borderColor: palette['on-warning'] }]}
      >
        <Text style={{ color: palette['on-warning'], fontWeight: '700' }}>{t('banner.stop')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  text: { flex: 1, fontSize: 14, fontWeight: '600' },
  stop: {
    minHeight: TOUCH_TARGET,
    minWidth: TOUCH_TARGET,
    paddingHorizontal: 14,
    borderWidth: 2,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
