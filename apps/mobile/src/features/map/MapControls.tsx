import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useTranslations } from 'use-intl';

import { usePreferences } from '@/providers/preferences';

import { TOUCH_MIN } from './TrailSheet';
import type { TrackingMode } from './tracking';

/** Size of the round map buttons, above the 48 px minimum. */
export const BUTTON_SIZE = 52;

function MapButton({
  glyph,
  label,
  onPress,
  active = false,
  state,
}: {
  glyph: string;
  label: string;
  onPress(): void;
  active?: boolean;
  state?: string;
}): ReactNode {
  const { palette } = usePreferences();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      accessibilityValue={state ? { text: state } : undefined}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: active ? palette.brand : palette.surface,
          borderColor: palette['border-strong'],
        },
      ]}
    >
      <Text
        accessible={false}
        style={[styles.glyph, { color: active ? palette['on-brand'] : palette.text }]}
      >
        {glyph}
      </Text>
    </Pressable>
  );
}

const LOCATE_GLYPH: Record<TrackingMode, string> = { free: '◎', follow: '◉', heading: '➤' };

/** Locate, compass and layers buttons; they sit bottom-right, within thumb reach. */
export function MapControls({
  mode,
  bearing,
  onLocate,
  onCompass,
  onLayers,
  layersOpen,
  terrain3d,
  onTerrain,
}: {
  mode: TrackingMode;
  bearing: number;
  onLocate(): void;
  onCompass(): void;
  onLayers(): void;
  layersOpen: boolean;
  terrain3d: boolean;
  onTerrain(): void;
}): ReactNode {
  const t = useTranslations('mobile-map');
  const labelFor: Record<TrackingMode, string> = {
    free: t('controls.locate'),
    follow: t('controls.locateHeading'),
    heading: t('controls.locateFree'),
  };
  const northUp = Math.abs(bearing) < 1;
  return (
    <View style={styles.column} accessibilityLabel={t('controls.label')}>
      <MapButton glyph="☰" label={t('controls.layers')} onPress={onLayers} active={layersOpen} />
      <MapButton
        glyph="3D"
        label={terrain3d ? t('controls.terrainOff') : t('controls.terrainOn')}
        onPress={onTerrain}
        active={terrain3d}
      />
      {northUp ? null : (
        <View style={{ transform: [{ rotate: `${-bearing}deg` }] }}>
          <MapButton glyph="⬆" label={t('controls.compass')} onPress={onCompass} />
        </View>
      )}
      <MapButton
        glyph={LOCATE_GLYPH[mode]}
        label={labelFor[mode]}
        state={t(`tracking.${mode === 'free' ? 'free' : mode}`)}
        active={mode !== 'free'}
        onPress={onLocate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  column: { gap: 12, alignItems: 'center' },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: BUTTON_SIZE / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: { fontSize: 22 },
});
