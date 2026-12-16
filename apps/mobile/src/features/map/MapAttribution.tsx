import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';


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
        hitSlop={14}
      >
        <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={palette.text} strokeWidth={2.2} strokeLinecap="round">
          <Circle cx="12" cy="12" r="9" />
          <Path d="M12 11v5M12 8h.01" />
        </Svg>
      </Pressable>
    </View>
  );
}

// A small badge, as on the web (#1354): little padding, short text; the button keeps a full
// touch area through hitSlop, not through its size.
const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 6,
    paddingVertical: 1,
    opacity: 0.92,
  },
  text: { flexShrink: 1, fontSize: 10 },
  button: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
