import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { TOUCH_MIN } from './TrailSheet';

/**
 * Attribution with every text from the map configuration (OSM: ODbL). Collapsed, the texts stay on
 * one truncated line; the button shows all of them.
 */
export function MapAttribution({ texts }: { texts: readonly string[] }): ReactNode {
  const t = useTranslations('mobile-map');
  const { palette } = usePreferences();
  const [expanded, setExpanded] = useState(false);
  const shown = texts.length > 0 ? texts.join(' | ') : t('attribution.unknown');
  return (
    <View
      style={[styles.pill, { backgroundColor: palette.surface, borderColor: palette.border }]}
      accessibilityLabel={t('attribution.label')}
    >
      <Text
        style={[styles.text, { color: palette.text }]}
        numberOfLines={expanded ? undefined : 1}
        ellipsizeMode="tail"
      >
        {shown}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(expanded ? 'attribution.hide' : 'attribution.show')}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((value) => !value)}
        style={styles.button}
      >
        <Text style={[styles.glyph, { color: palette.text }]}>ⓘ</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    paddingLeft: 12,
    minHeight: TOUCH_MIN,
  },
  text: { flex: 1, fontSize: 12 },
  button: {
    width: TOUCH_MIN,
    height: TOUCH_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: { fontSize: 20 },
});
