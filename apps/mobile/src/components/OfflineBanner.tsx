import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { IconText } from '@/components/ui/StatusIcon';
import { useTranslations } from 'use-intl';

import { useIsOffline } from '@/lib/network';
import { usePreferences } from '@/providers/preferences';

/** Always text plus an icon glyph, never colour alone. */
export function OfflineBanner(): ReactNode {
  const t = useTranslations('mobile-common');
  const { palette } = usePreferences();
  const offline = useIsOffline();
  if (!offline) return null;
  return (
    <View
      accessible
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: palette.warning }]}
    >
      <IconText glyph="⚠" style={[styles.text, { color: palette['on-warning'] }]}>
        {t('offline.banner')}
      </IconText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { paddingVertical: 8, paddingHorizontal: 16, alignItems: 'center' },
  text: { fontSize: 14, fontWeight: '600' },
});
